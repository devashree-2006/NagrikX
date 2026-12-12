const fs = require("fs");
const path = require("path");
const axios = require("axios");
const Complaint = require("../models/Complaint");
const Department = require("../models/Department");
const AuthorityContact = require("../models/AuthorityContact");
const { UPLOAD_DIR, cleanupFiles } = require("../middleware/uploadMiddleware");
const {
  buildComplaintScopeQuery,
  buildContainsInsensitiveRegex,
  buildExactInsensitiveRegex,
} = require("../utils/jurisdiction");
const {
  createAndDispatchNotification,
  notifyUsers,
  findJurisdictionSeniorOfficers,
} = require("../utils/notificationService");
const {
  ALLOWED_CATEGORIES,
  analyzeComplaintSubmission,
} = require("../utils/aiService");
const {
  PRIMARY_CITIZEN_DEPARTMENTS,
  PRIMARY_CATEGORY_TO_DEPARTMENT,
  ensureDefaultDepartments,
} = require("../utils/departmentDefaults");
const { getInitialSlaHours } = require("../utils/slaEscalationService");
const {
  getCitizenRewardSummary,
  requestCitizenVoucher,
} = require("../utils/rewardService");
const { isValidObjectId, asCleanString, parsePagination } = require("../utils/requestSanitizers");

const departmentMapping = {
  "Roads and Infrastructure": "Public Works Department",
  "Water Supply": "Water Supply Department",
  Electricity: "Electricity Department",
  Streetlights: "Municipal Electrical Department",
  "Sanitation and Waste": "Sanitation Department",
  Drainage: "Drainage Department",
  "Public Safety": "Public Safety Department",
  Other: "Municipal Administration",
};

const ALLOWED_DEPARTMENTS = Array.from(new Set(Object.values(departmentMapping)));
const RESOLVED_STATUSES = ["Verified Resolved", "Resolved"];
const PENDING_STATUSES = [
  "Submitted",
  "Under Review",
  "Under Verification",
  "Verified",
];
const IN_PROGRESS_STATUSES = [
  "Assigned",
  "In Progress",
  "Resolution Submitted",
  "Reopened",
  "Escalated",
];

// Submit a new complaint (JSON or multipart/form-data with evidence files)
const createComplaint = async (req, res) => {
  try {
    const {
      title,
      description,
      category,
      department,
      location,
      administrativeArea,
      latitude,
      longitude,
      aiAnalysis,
      directContactLog,
    } = req.body || {};

    const cleanTitle = asCleanString(title);
    const cleanDescription = asCleanString(description);
    const cleanCategory = asCleanString(category);
    const cleanLocation = asCleanString(location);

    if (!cleanTitle || !cleanDescription || !cleanCategory || !cleanLocation) {
      cleanupFiles(req.files);
      return res.status(400).json({
        success: false,
        message: "Please provide all required complaint details.",
      });
    }

    if (
      cleanTitle.length > 120 ||
      cleanDescription.length > 3000 ||
      cleanLocation.length > 300
    ) {
      cleanupFiles(req.files);
      return res.status(400).json({
        success: false,
        message: "Complaint title, description, or location length is invalid.",
      });
    }

    const allowedCategories = Object.keys(departmentMapping);
    if (!allowedCategories.includes(cleanCategory)) {
      cleanupFiles(req.files);
      return res.status(400).json({
        success: false,
        message: "Invalid complaint category.",
      });
    }

    let resolvedDepartment = departmentMapping[cleanCategory];
    const cleanDept = asCleanString(department);
    if (cleanDept) {
      const matchingDeptDoc = await Department.findOne({
        name: cleanDept,
        isActive: true,
      }).select("name");

      if (!ALLOWED_DEPARTMENTS.includes(cleanDept) && !matchingDeptDoc) {
        cleanupFiles(req.files);
        return res.status(400).json({
          success: false,
          message: "Invalid department selection.",
        });
      }
      resolvedDepartment = matchingDeptDoc ? matchingDeptDoc.name : cleanDept;
    }

    const parsedLatitude =
      latitude === undefined || latitude === null || latitude === ""
        ? null
        : Number(latitude);

    const parsedLongitude =
      longitude === undefined || longitude === null || longitude === ""
        ? null
        : Number(longitude);

    if (
      (parsedLatitude !== null &&
        (!Number.isFinite(parsedLatitude) ||
          parsedLatitude < -90 ||
          parsedLatitude > 90)) ||
      (parsedLongitude !== null &&
        (!Number.isFinite(parsedLongitude) ||
          parsedLongitude < -180 ||
          parsedLongitude > 180))
    ) {
      cleanupFiles(req.files);
      return res.status(400).json({
        success: false,
        message: "Invalid GPS coordinates.",
      });
    }

    // Prevent accidental rapid duplicate submission within 15 seconds
    const recentDuplicate = await Complaint.findOne({
      citizen: req.user._id,
      title: cleanTitle,
      "location.address": cleanLocation,
      createdAt: { $gt: new Date(Date.now() - 15 * 1000) },
    });

    if (recentDuplicate) {
      cleanupFiles(req.files);
      return res.status(409).json({
        success: false,
        message:
          "A matching complaint was just submitted. Check My Complaints to track it.",
      });
    }

    const deptDocForSla = await Department.findOne({
      name: resolvedDepartment,
    }).select("slaHours");
    const slaHours = Math.max(deptDocForSla?.slaHours || 0, getInitialSlaHours());

    let parsedDirectContact = undefined;
    if (directContactLog) {
      let dcObj = directContactLog;
      if (typeof directContactLog === "string") {
        try {
          dcObj = JSON.parse(directContactLog);
        } catch {
          dcObj = null;
        }
      }
      if (dcObj && typeof dcObj === "object" && ["call", "email"].includes(dcObj.contactedVia)) {
        parsedDirectContact = {
          contactedVia: dcObj.contactedVia,
          authorityName: asCleanString(dcObj.authorityName).slice(0, 120),
          authorityDesignation: asCleanString(dcObj.authorityDesignation).slice(0, 120),
          authorityEmail: asCleanString(dcObj.authorityEmail).slice(0, 180),
          authorityPhone: asCleanString(dcObj.authorityPhone).slice(0, 25),
          contactedAt: new Date(),
        };
      }
    }

    let parsedAiMetadata = undefined;
    if (aiAnalysis) {
      let aiObj = aiAnalysis;
      if (typeof aiAnalysis === "string") {
        try {
          aiObj = JSON.parse(aiAnalysis);
        } catch {
          aiObj = null;
        }
      }
      if (aiObj && typeof aiObj === "object" && aiObj.isAiGenerated === true) {
        const sCat = asCleanString(aiObj.suggestedCategory);
        const sDept = asCleanString(aiObj.recommendedDepartment);
        const cConf = Number(aiObj.categoryConfidence);
        const dConf = Number(aiObj.departmentConfidence);
        parsedAiMetadata = {
          aiAnalyzed: true,
          provider: asCleanString(aiObj.provider).slice(0, 40),
          model: asCleanString(aiObj.model).slice(0, 60),
          suggestedCategory: ALLOWED_CATEGORIES.includes(sCat) ? sCat : "",
          categoryConfidence: Number.isFinite(cConf)
            ? Math.max(0, Math.min(1, cConf))
            : null,
          categoryReason: asCleanString(aiObj.categoryReason).slice(0, 300),
          recommendedDepartment: sDept.slice(0, 120),
          departmentConfidence: Number.isFinite(dConf)
            ? Math.max(0, Math.min(1, dConf))
            : null,
          departmentReason: asCleanString(aiObj.departmentReason).slice(0, 300),
          citizenOverrodeCategory: Boolean(sCat && sCat !== cleanCategory),
          citizenOverrodeDepartment: Boolean(sDept && sDept !== resolvedDepartment),
          duplicateCheckMethod: asCleanString(aiObj.duplicateCheckMethod).slice(0, 60),
          duplicateFlaggedCount: Math.max(
            0,
            parseInt(aiObj.duplicateFlaggedCount, 10) || 0
          ),
          analyzedAt: new Date(),
        };
      }
    }

    const complainantName = asCleanString(req.user?.name).slice(0, 120);
    const complainantEmail = asCleanString(req.user?.email).toLowerCase().slice(0, 180);
    const complainantPhone = asCleanString(req.user?.phone).slice(0, 25);

    if (!complainantName || !complainantEmail || !complainantPhone) {
      cleanupFiles(req.files);
      return res.status(400).json({
        success: false,
        message:
          "Your registered full name, email address, and mobile number must be complete on your profile before submitting a complaint.",
      });
    }

    const complaint = new Complaint({
      citizen: req.user._id,
      complainantContact: {
        name: complainantName,
        email: complainantEmail,
        phone: complainantPhone,
      },
      title: cleanTitle,
      description: cleanDescription,
      category: cleanCategory,
      location: {
        address: cleanLocation,
        coordinates: {
          latitude: parsedLatitude,
          longitude: parsedLongitude,
        },
      },
      administrativeArea: asCleanString(administrativeArea).slice(0, 150),
      assignedDepartment: resolvedDepartment,
      dueDate: new Date(Date.now() + slaHours * 60 * 60 * 1000),
      status: "Submitted",
      ...(parsedAiMetadata ? { aiMetadata: parsedAiMetadata } : {}),
      ...(parsedDirectContact ? { directContactLog: parsedDirectContact } : {}),
      timeline: [
        {
          action: "Complaint Submitted",
          description: parsedDirectContact
            ? `Citizen submitted a new complaint routed to ${resolvedDepartment} and logged a prior direct ${parsedDirectContact.contactedVia} to ${parsedDirectContact.authorityName || "local authority"}.`
            : `Citizen submitted a new complaint routed to ${resolvedDepartment}.`,
          performedBy: req.user._id,
          performedByRole: "citizen",
        },
      ],
    });

    if (Array.isArray(req.files) && req.files.length > 0) {
      complaint.evidence = req.files.map((file) => ({
        filename: file.filename,
        originalName: file.originalname,
        mimeType: file.mimetype,
        size: file.size,
        url: `/api/complaints/${complaint._id}/evidence/${file.filename}`,
      }));
    }

    await complaint.save();

    await createAndDispatchNotification({
      recipientUser: req.user,
      complaint,
      title: `Complaint Submitted: ${complaint.complaintId}`,
      message: `Your grievance "${complaint.title}" has been received and routed to ${complaint.assignedDepartment}.`,
      notificationType: "complaint_submitted",
      deduplicationKey: `submitted:${complaint._id}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailStatusUpdates",
      emailConfig: {
        subject: `[NagrikX] Complaint Received — ${complaint.complaintId}`,
        heading: "Complaint Submitted Successfully",
        summary: `We have received your grievance (${complaint.complaintId}) and routed it to ${complaint.assignedDepartment}. You can track progress anytime in NagrikX.`,
      },
    });

    return res.status(201).json({
      success: true,
      message: "Complaint submitted successfully.",
      complaint,
    });
  } catch (error) {
    cleanupFiles(req.files);
    console.error("Create complaint error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to submit complaint right now.",
    });
  }
};

// Get live dashboard overview statistics & recent complaints for the logged-in citizen
const getCitizenOverview = async (req, res) => {
  try {
    const scope = { citizen: req.user._id };

    const [total, pending, inProgress, resolved, rejected, recentComplaints] =
      await Promise.all([
        Complaint.countDocuments(scope),
        Complaint.countDocuments({
          ...scope,
          status: { $in: PENDING_STATUSES },
        }),
        Complaint.countDocuments({
          ...scope,
          status: { $in: IN_PROGRESS_STATUSES },
        }),
        Complaint.countDocuments({
          ...scope,
          status: { $in: RESOLVED_STATUSES },
        }),
        Complaint.countDocuments({ ...scope, status: "Rejected" }),
        Complaint.find(scope)
          .select("-inspectionNotes")
          .populate("assignedOfficer", "name role department")
          .sort({ updatedAt: -1 })
          .limit(5),
      ]);

    return res.status(200).json({
      success: true,
      stats: {
        total,
        pending,
        inProgress,
        resolved,
        rejected,
      },
      recentComplaints,
    });
  } catch (error) {
    console.error("Get citizen overview error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load dashboard overview right now.",
    });
  }
};

// Get all complaints submitted by the logged-in citizen with search, filters, and pagination
const getMyComplaints = async (req, res) => {
  try {
    const conditions = [{ citizen: req.user._id }];

    const searchParam = asCleanString(req.query.search);
    if (searchParam) {
      const regex = buildContainsInsensitiveRegex(searchParam);
      conditions.push({
        $or: [
          { complaintId: regex },
          { title: regex },
          { "location.address": regex },
        ],
      });
    }

    const statusParam = asCleanString(req.query.status);
    if (statusParam && statusParam !== "All") {
      if (statusParam === "Resolved") {
        conditions.push({ status: { $in: RESOLVED_STATUSES } });
      } else {
        conditions.push({ status: statusParam });
      }
    }

    const categoryParam = asCleanString(req.query.category);
    if (categoryParam && categoryParam !== "All") {
      conditions.push({ category: categoryParam });
    }

    const dateFromParam = asCleanString(req.query.dateFrom);
    const dateToParam = asCleanString(req.query.dateTo);
    if (dateFromParam || dateToParam) {
      const createdAtFilter = {};
      const dateOnlyRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (dateFromParam) {
        const fromDate = dateOnlyRegex.test(dateFromParam)
          ? new Date(`${dateFromParam}T00:00:00`)
          : new Date(dateFromParam);
        if (!Number.isNaN(fromDate.getTime())) {
          createdAtFilter.$gte = fromDate;
        }
      }
      if (dateToParam) {
        const toDate = dateOnlyRegex.test(dateToParam)
          ? new Date(`${dateToParam}T23:59:59.999`)
          : new Date(dateToParam);
        if (!Number.isNaN(toDate.getTime())) {
          if (!dateOnlyRegex.test(dateToParam)) {
            toDate.setHours(23, 59, 59, 999);
          }
          createdAtFilter.$lte = toDate;
        }
      }
      if (Object.keys(createdAtFilter).length > 0) {
        conditions.push({ createdAt: createdAtFilter });
      }
    }

    const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

    const { page, limit, skip } = parsePagination(req.query, 10, 50);

    const [complaints, total] = await Promise.all([
      Complaint.find(filter)
        .select("-inspectionNotes")
        .populate("assignedOfficer", "name role department")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Complaint.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      count: complaints.length,
      complaints,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error("Get complaints error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch complaints right now.",
    });
  }
};

// Get one complaint belonging to the logged-in citizen
const getComplaintById = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid complaint ID.",
      });
    }

    const complaint = await Complaint.findOne({
      _id: req.params.id,
      citizen: req.user._id,
    })
      .select("-inspectionNotes")
      .populate("citizen", "name email phone")
      .populate("assignedOfficer", "name role department administrativeArea")
      .populate("reviewedBy", "name role")
      .populate("escalatedBy", "name role")
      .populate("infoRequests.requestedBy", "name role")
      .populate("timeline.performedBy", "name role");

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: "Complaint not found.",
      });
    }

    return res.status(200).json({
      success: true,
      complaint,
    });
  } catch (error) {
    console.error("Get complaint details error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch complaint details right now.",
    });
  }
};

// Serve protected evidence files only to authorized owner/authorities
const getComplaintEvidence = async (req, res) => {
  try {
    const { id, filename } = req.params;
    if (!isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid complaint ID.",
      });
    }

    const safeName = path.basename(String(filename || ""));
    if (!safeName || safeName !== filename) {
      return res.status(400).json({
        success: false,
        message: "Invalid filename.",
      });
    }

    const scope = await buildComplaintScopeQuery(req.user);
    const filter =
      Object.keys(scope).length > 0 ? { $and: [{ _id: id }, scope] } : { _id: id };

    const complaint = await Complaint.findOne(filter).select(
      "evidence authorityResolution.evidence"
    );

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: "Evidence not found or access denied.",
      });
    }

    const allFiles = [
      ...(complaint.evidence || []),
      ...(complaint.authorityResolution?.evidence || []),
    ];

    const matched = allFiles.find(
      (item) =>
        item.filename === safeName ||
        (item.url && item.url.endsWith(`/${safeName}`))
    );

    if (!matched) {
      return res.status(404).json({
        success: false,
        message: "Evidence file not found.",
      });
    }

    const filePath = path.resolve(UPLOAD_DIR, safeName);
    if (!filePath.startsWith(path.resolve(UPLOAD_DIR)) || !fs.existsSync(filePath)) {
      return res.status(404).json({
        success: false,
        message: "Evidence file is unavailable on storage.",
      });
    }

    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${safeName.replace(/"/g, "")}"`
    );
    if (matched.mimeType) {
      res.setHeader("Content-Type", matched.mimeType);
    }
    return res.sendFile(filePath);
  } catch (error) {
    console.error("Get complaint evidence error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to retrieve evidence file.",
    });
  }
};

// Citizen responds to an officer's additional information request
const respondToInfoRequest = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid complaint ID.",
      });
    }

    const { response } = req.body || {};
    if (typeof response !== "string" || !response.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please provide your response details.",
      });
    }

    const cleanResponse = response.trim();
    if (cleanResponse.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Response cannot exceed 1000 characters.",
      });
    }

    const complaint = await Complaint.findOne({
      _id: req.params.id,
      citizen: req.user._id,
    });

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: "Complaint not found.",
      });
    }

    const openReq = [...(complaint.infoRequests || [])]
      .reverse()
      .find((item) => !item.response);

    if (!openReq) {
      return res.status(400).json({
        success: false,
        message: "There is no pending information request to respond to.",
      });
    }

    openReq.response = cleanResponse;
    openReq.respondedAt = new Date();
    complaint.timeline.push({
      action: "Citizen Information Provided",
      description: cleanResponse,
      performedBy: req.user._id,
      performedByRole: "citizen",
    });

    await complaint.save();

    if (complaint.assignedOfficer) {
      await createAndDispatchNotification({
        recipientId: complaint.assignedOfficer,
        complaint,
        title: `Citizen Information Received: ${complaint.complaintId}`,
        message: `Citizen responded to your information request on "${complaint.title}".`,
        notificationType: "info_responded",
        deduplicationKey: `info_resp:${complaint._id}:${openReq._id}`,
        actionRoute: "My Assignments",
        preferenceKey: "emailInfoRequests",
        emailConfig: {
          subject: `[NagrikX] Citizen Response Received — ${complaint.complaintId}`,
          heading: "Additional Information Provided",
          summary: `The citizen has responded to your information request on ${complaint.complaintId}. Open your Field Workspace to review.`,
        },
      });
    }

    const updated = await Complaint.findById(complaint._id)
      .select("-inspectionNotes")
      .populate("assignedOfficer", "name role department")
      .populate("infoRequests.requestedBy", "name role")
      .populate("timeline.performedBy", "name role");

    return res.status(200).json({
      success: true,
      message: "Your response has been shared with the assigned authority.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Respond info request error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to submit your response right now.",
    });
  }
};

// Citizen submits rating and feedback on a resolved complaint (prevent duplicates)
const submitCitizenFeedback = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid complaint ID.",
      });
    }

    const { rating, comment, satisfied } = req.body || {};
    const numericRating = Number(rating);

    if (
      !Number.isInteger(numericRating) ||
      numericRating < 1 ||
      numericRating > 5
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide a rating between 1 and 5.",
      });
    }

    const cleanComment = typeof comment === "string" ? comment.trim() : "";
    if (cleanComment.length > 1500) {
      return res.status(400).json({
        success: false,
        message: "Feedback comment cannot exceed 1500 characters.",
      });
    }

    const complaint = await Complaint.findOne({
      _id: req.params.id,
      citizen: req.user._id,
    });

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: "Complaint not found.",
      });
    }

    if (!RESOLVED_STATUSES.includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: "Feedback can only be submitted after a complaint is resolved.",
      });
    }

    if (complaint.citizenReviewedAt || complaint.citizenRating !== null) {
      return res.status(409).json({
        success: false,
        message: "Feedback has already been submitted for this complaint.",
      });
    }

    const isSatisfied = satisfied !== false;
    complaint.citizenRating = numericRating;
    complaint.citizenReview = cleanComment;
    complaint.citizenReviewedAt = new Date();
    complaint.verification = {
      ...(complaint.verification?.toObject?.() || complaint.verification || {}),
      citizenDecision: isSatisfied ? "confirmed" : "rejected",
      citizenFeedback: cleanComment,
      citizenRespondedAt: new Date(),
    };

    complaint.timeline.push({
      action: isSatisfied
        ? "Citizen Feedback Submitted"
        : "Citizen Reported Unsatisfactory Resolution",
      description: cleanComment
        ? `Rated ${numericRating}/5 — ${cleanComment}`
        : `Rated resolution ${numericRating}/5.`,
      performedBy: req.user._id,
      performedByRole: "citizen",
    });

    await complaint.save();

    const seniorTargets = await findJurisdictionSeniorOfficers(complaint);
    const feedbackTargets = [
      ...(complaint.assignedOfficer ? [complaint.assignedOfficer] : []),
      ...seniorTargets,
    ];
    await notifyUsers(feedbackTargets, () => ({
      complaint,
      title: `Citizen Feedback Submitted: ${complaint.complaintId}`,
      message: `Citizen rated the resolution ${numericRating}/5 (${isSatisfied ? "Satisfied" : "Unsatisfactory"}) for "${complaint.title}".`,
      notificationType: "status_updated",
      deduplicationKey: `feedback:${complaint._id}`,
      actionRoute: complaint.assignedOfficer ? "Completed Work" : "Jurisdiction Queue",
      preferenceKey: "emailStatusUpdates",
    }));

    const updated = await Complaint.findById(complaint._id)
      .select("-inspectionNotes")
      .populate("assignedOfficer", "name role department")
      .populate("timeline.performedBy", "name role");

    return res.status(200).json({
      success: true,
      message: "Thank you for your feedback.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Submit feedback error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to submit feedback right now.",
    });
  }
};

// Citizen requests reopening for an unsatisfactory resolved complaint
const reopenComplaint = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid complaint ID.",
      });
    }

    const { reason } = req.body || {};
    if (typeof reason !== "string" || reason.trim().length < 5) {
      return res.status(400).json({
        success: false,
        message: "Please provide a clear reason (at least 5 characters) to reopen.",
      });
    }

    const cleanReason = reason.trim();
    if (cleanReason.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Reopen reason cannot exceed 1000 characters.",
      });
    }

    const complaint = await Complaint.findOne({
      _id: req.params.id,
      citizen: req.user._id,
    });

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: "Complaint not found.",
      });
    }

    if (
      ![...RESOLVED_STATUSES, "Resolution Submitted"].includes(complaint.status)
    ) {
      return res.status(400).json({
        success: false,
        message: `Complaints in "${complaint.status}" status cannot be reopened.`,
      });
    }

    complaint.status = "Reopened";
    complaint.reopenCount = (complaint.reopenCount || 0) + 1;
    complaint.reopenReason = cleanReason;
    complaint.verification = {
      ...(complaint.verification?.toObject?.() || complaint.verification || {}),
      citizenDecision: "rejected",
      citizenFeedback: cleanReason,
      citizenRespondedAt: new Date(),
    };

    complaint.timeline.push({
      action: "Complaint Reopened by Citizen",
      description: cleanReason,
      performedBy: req.user._id,
      performedByRole: "citizen",
    });

    await complaint.save();

    const seniorTargets = await findJurisdictionSeniorOfficers(complaint);
    const reopenTargets = [
      ...(complaint.assignedOfficer ? [complaint.assignedOfficer] : []),
      ...seniorTargets,
    ];
    await notifyUsers(reopenTargets, () => ({
      complaint,
      title: `Complaint Reopened: ${complaint.complaintId}`,
      message: `Citizen requested reopening for "${complaint.title}".`,
      notificationType: "complaint_reopened",
      deduplicationKey: `reopened:${complaint._id}:v${complaint.reopenCount}`,
      actionRoute: complaint.assignedOfficer ? "My Assignments" : "Jurisdiction Queue",
      preferenceKey: "emailStatusUpdates",
      emailConfig: {
        subject: `[NagrikX] Complaint Reopened — ${complaint.complaintId}`,
        heading: "Complaint Reopened by Citizen",
        summary: `Complaint ${complaint.complaintId} ("${complaint.title}") has been reopened by the citizen for further review and action.`,
      },
    }));

    const updated = await Complaint.findById(complaint._id)
      .select("-inspectionNotes")
      .populate("assignedOfficer", "name role department")
      .populate("timeline.performedBy", "name role");

    return res.status(200).json({
      success: true,
      message: "Complaint has been reopened for further action.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Reopen complaint error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to reopen complaint right now.",
    });
  }
};

// Public non-PII complaint tracking by complaintId (e.g. NGX-1A2B3C4D)
const trackPublicComplaint = async (req, res) => {
  try {
    const rawId = String(req.params.complaintId || "").trim().toUpperCase();

    if (!/^NGX-[A-Z0-9]{4,16}$/.test(rawId)) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid complaint ID (e.g. NGX-1A2B3C4D).",
      });
    }

    const complaint = await Complaint.findOne({ complaintId: rawId }).select(
      "complaintId title category assignedDepartment status priority administrativeArea createdAt updatedAt dueDate timeline.action timeline.performedByRole timeline.createdAt"
    );

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: "No complaint found with that tracking ID.",
      });
    }

    return res.status(200).json({
      success: true,
      tracking: {
        complaintId: complaint.complaintId,
        title: complaint.title,
        category: complaint.category,
        assignedDepartment: complaint.assignedDepartment,
        status: complaint.status,
        priority: complaint.priority || "Medium",
        locationArea: complaint.administrativeArea || "Registered Area",
        submittedAt: complaint.createdAt,
        lastUpdatedAt: complaint.updatedAt,
        dueDate: complaint.dueDate,
        timeline: (complaint.timeline || []).map((item) => ({
          action: item.action,
          performedByRole: item.performedByRole,
          createdAt: item.createdAt,
        })),
      },
    });
  } catch (error) {
    console.error("Public track complaint error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to look up complaint status right now.",
    });
  }
};

// Analyze a grievance draft for AI categorization, active department routing, and duplicate detection
const analyzeComplaintDraft = async (req, res) => {
  try {
    const {
      title,
      description,
      category,
      location,
      administrativeArea,
      latitude,
      longitude,
      excludeComplaintId,
    } = req.body || {};

    const cleanDescription = asCleanString(description);
    const cleanTitle = asCleanString(title);

    if (cleanDescription.length < 10) {
      return res.status(400).json({
        success: false,
        message: "Please enter at least 10 characters in the description for analysis.",
      });
    }

    if (cleanDescription.length > 3000 || cleanTitle.length > 120) {
      return res.status(400).json({
        success: false,
        message: "Title or description exceeds the allowed length.",
      });
    }

    const parsedLat =
      latitude === undefined || latitude === null || latitude === ""
        ? null
        : Number(latitude);
    const parsedLng =
      longitude === undefined || longitude === null || longitude === ""
        ? null
        : Number(longitude);

    const analysis = await analyzeComplaintSubmission({
      title: cleanTitle,
      description: cleanDescription,
      category: asCleanString(category),
      location: asCleanString(location).slice(0, 300),
      administrativeArea: asCleanString(administrativeArea).slice(0, 150),
      latitude: Number.isFinite(parsedLat) ? parsedLat : null,
      longitude: Number.isFinite(parsedLng) ? parsedLng : null,
      excludeComplaintId: isValidObjectId(excludeComplaintId)
        ? excludeComplaintId
        : null,
    });

    return res.status(200).json({
      success: true,
      ...analysis,
    });
  } catch (error) {
    console.error("Complaint AI analysis error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Unable to analyze complaint draft right now.",
    });
  }
};

// Return active civic departments for citizen complaint filing dropdowns
const getActiveDepartmentsForCitizen = async (req, res) => {
  try {
    await ensureDefaultDepartments();
    const departments = await Department.find({ isActive: true })
      .select("name code description responsibilities mappedCategories slaHours")
      .sort({ name: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      departments,
      primaryDepartments: PRIMARY_CITIZEN_DEPARTMENTS,
      categoryDepartmentMap: PRIMARY_CATEGORY_TO_DEPARTMENT,
    });
  } catch (error) {
    console.error("Get active departments error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Unable to fetch active departments.",
    });
  }
};

const haversineDistanceKm = (lat1, lng1, lat2, lng2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

// Look up the nearest verified lower-level authority contact by department and location
const lookupNearestAuthorityContact = async (req, res) => {
  try {
    const department = asCleanString(req.query.department);
    const address = asCleanString(req.query.address);
    const area = asCleanString(req.query.area);
    const latNum = req.query.lat !== undefined && req.query.lat !== "" ? Number(req.query.lat) : null;
    const lngNum = req.query.lng !== undefined && req.query.lng !== "" ? Number(req.query.lng) : null;
    const hasGps =
      Number.isFinite(latNum) &&
      Number.isFinite(lngNum) &&
      latNum >= -90 &&
      latNum <= 90 &&
      lngNum >= -180 &&
      lngNum <= 180;

    if (!department) {
      return res.status(400).json({
        success: false,
        message: "Department is required to look up the nearest authority contact.",
      });
    }

    const deptNamesToSearch = [department];
    if (department.toLowerCase() === "roadways department") {
      deptNamesToSearch.push("Public Works Department");
    }

    const contacts = await AuthorityContact.find({
      isActive: true,
      verificationStatus: "verified",
      department: { $in: deptNamesToSearch.map((d) => buildExactInsensitiveRegex(d)) },
    })
      .select("name designation department phone email ward locality administrativeArea coordinates verificationStatus")
      .lean();

    if (!contacts.length) {
      return res.status(200).json({
        success: true,
        found: false,
        contact: null,
        message: `No verified local authority contact is currently configured for ${department}${
          area || address ? " in this area" : ""
        }.`,
      });
    }

    const locationTokens = new Set(
      `${address} ${area}`
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length >= 3)
    );

    const scored = contacts
      .map((c) => {
        const contactLat = c.coordinates?.latitude;
        const contactLng = c.coordinates?.longitude;
        const contactHasGps =
          typeof contactLat === "number" &&
          typeof contactLng === "number" &&
          Number.isFinite(contactLat) &&
          Number.isFinite(contactLng);

        const distanceKm =
          hasGps && contactHasGps
            ? Number(haversineDistanceKm(latNum, lngNum, contactLat, contactLng).toFixed(2))
            : null;

        const contactTokens = `${c.ward || ""} ${c.locality || ""} ${c.administrativeArea || ""}`
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((t) => t.length >= 3);

        let textMatches = 0;
        contactTokens.forEach((tok) => {
          if (locationTokens.has(tok)) textMatches += 1;
        });

        const exactDeptBonus =
          String(c.department || "").toLowerCase() === department.toLowerCase() ? 2 : 0;

        // Score higher for text match + exact department + closer GPS distance
        const gpsBonus =
          distanceKm !== null ? Math.max(0, 10 - Math.min(10, distanceKm)) : 0;
        const score = exactDeptBonus + textMatches * 5 + gpsBonus;

        return {
          ...c,
          distanceKm,
          textMatches,
          score,
        };
      })
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (a.distanceKm !== null && b.distanceKm !== null) {
          return a.distanceKm - b.distanceKm;
        }
        return 0;
      });

    const best = scored[0];
    const hasLocationCriteria = locationTokens.size > 0 || hasGps;
    const isJurisdictionMatch =
      !hasLocationCriteria ||
      best.textMatches > 0 ||
      (best.distanceKm !== null && best.distanceKm <= 35) ||
      /^all(\s+areas)?$/i.test(String(best.administrativeArea || "").trim());

    if (!isJurisdictionMatch) {
      return res.status(200).json({
        success: true,
        found: false,
        contact: null,
        message: `No verified lower-level authority contact is currently available for ${department} in this location. Please submit your complaint through NagrikX below so it is tracked and routed automatically.`,
      });
    }

    const sanitizedPhone = String(best.phone || "").replace(/[^\d+]/g, "");

    return res.status(200).json({
      success: true,
      found: true,
      contact: {
        _id: best._id,
        name: best.name,
        designation: best.designation,
        department: best.department,
        phone: best.phone,
        telUri: sanitizedPhone ? `tel:${sanitizedPhone}` : "",
        email: best.email,
        ward: best.ward,
        locality: best.locality,
        administrativeArea: best.administrativeArea,
        verificationStatus: best.verificationStatus,
        distanceKm: best.distanceKm,
        matchedBy:
          best.distanceKm !== null
            ? `GPS proximity (~${best.distanceKm} km away)`
            : best.textMatches > 0
              ? "Jurisdiction / locality match"
              : "Department default verified contact",
      },
    });
  } catch (error) {
    console.error("Authority contact lookup error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Unable to look up nearest verified authority contact.",
    });
  }
};

// Return Citizen Reward balance, resolved complaint transactions, 20-point progress & vouchers
const getMyRewards = async (req, res) => {
  try {
    const summary = await getCitizenRewardSummary(req.user._id);
    return res.status(200).json({
      success: true,
      rewards: summary,
    });
  } catch (error) {
    console.error("Get citizen rewards error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Unable to load reward points right now.",
    });
  }
};

// Citizen requests an evaluation reward voucher once reaching 20 points
const requestMyVoucher = async (req, res) => {
  try {
    const result = await requestCitizenVoucher(req.user._id);
    if (!result.ok) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
      });
    }
    const summary = await getCitizenRewardSummary(req.user._id);
    return res.status(result.status).json({
      success: true,
      message: result.message,
      voucher: result.voucher,
      rewards: summary,
    });
  } catch (error) {
    console.error("Request reward voucher error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Unable to request reward voucher right now.",
    });
  }
};

// Reverse geocode coordinates into a readable address and locality using OpenStreetMap Nominatim
const reverseGeocodeCoordinates = async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);

    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      return res.status(400).json({
        success: false,
        message: "Valid latitude and longitude coordinates are required.",
      });
    }

    const response = await axios.get("https://nominatim.openstreetmap.org/reverse", {
      params: {
        format: "jsonv2",
        lat,
        lon: lng,
        addressdetails: 1,
        zoom: 18,
      },
      headers: {
        "User-Agent": "NagrikX-CivicPlatform/1.0",
        "Accept-Language": "en",
      },
      timeout: 6000,
    });

    const data = response.data || {};
    const addr = data.address || {};

    const streetParts = [
      addr.road || addr.pedestrian || addr.footway || addr.residential,
      addr.neighbourhood || addr.quarter || addr.hamlet,
      addr.suburb || addr.city_district || addr.town || addr.village || addr.city,
      addr.state,
    ].filter((part) => typeof part === "string" && part.trim());

    const uniqueParts = Array.from(new Set(streetParts));
    const readableAddress = (
      uniqueParts.length >= 2 ? uniqueParts.join(", ") : data.display_name || uniqueParts[0] || ""
    )
      .trim()
      .slice(0, 300);

    const locality = String(
      addr.city ||
        addr.town ||
        addr.village ||
        addr.suburb ||
        addr.city_district ||
        addr.state_district ||
        addr.county ||
        ""
    )
      .trim()
      .slice(0, 150);

    return res.status(200).json({
      success: true,
      available: Boolean(readableAddress),
      address: readableAddress,
      locality,
    });
  } catch (error) {
    console.warn("Reverse geocoding fallback:", error.message);
    return res.status(200).json({
      success: true,
      available: false,
      address: "",
      locality: "",
    });
  }
};

module.exports = {
  createComplaint,
  getCitizenOverview,
  getMyComplaints,
  getComplaintById,
  getComplaintEvidence,
  respondToInfoRequest,
  submitCitizenFeedback,
  reopenComplaint,
  trackPublicComplaint,
  analyzeComplaintDraft,
  getActiveDepartmentsForCitizen,
  reverseGeocodeCoordinates,
  lookupNearestAuthorityContact,
  getMyRewards,
  requestMyVoucher,
};
