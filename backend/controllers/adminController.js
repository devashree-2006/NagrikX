const Complaint = require("../models/Complaint");
const User = require("../models/User");
const Department = require("../models/Department");
const AuthorityInvite = require("../models/AuthorityInvite");
const AuthorityContact = require("../models/AuthorityContact");
const Voucher = require("../models/Voucher");
const { adminReviewVoucher } = require("../utils/rewardService");
const { ensureDefaultDepartments } = require("../utils/departmentDefaults");
const {
  ALLOWED_CATEGORIES,
  analyzeComplaintSubmission,
} = require("../utils/aiService");
const {
  buildContainsInsensitiveRegex,
  buildExactInsensitiveRegex,
} = require("../utils/jurisdiction");
const {
  createAndDispatchNotification,
  notifyUsers,
  findDistrictAuthorities,
} = require("../utils/notificationService");
const {
  isValidObjectId,
  asCleanString,
  parsePagination,
} = require("../utils/requestSanitizers");

const AUTHORITY_ROLES = [
  "field_officer",
  "senior_officer",
  "district_authority",
  "officer",
];
const EDITABLE_AUTHORITY_ROLES = [
  "field_officer",
  "senior_officer",
  "district_authority",
];
const SUPERVISOR_ROLES = ["senior_officer", "district_authority", "admin"];
const RESOLVED_STATUSES = ["Verified Resolved", "Resolved"];
const CLOSED_STATUSES = ["Verified Resolved", "Resolved", "Rejected"];
const PRIORITIES = ["Low", "Medium", "High", "Critical"];

const parseStringList = (val) => {
  if (Array.isArray(val)) {
    return val.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof val === "string") {
    return val
      .split(/[\n,]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
};

const populateAdminComplaint = (query) =>
  query
    .populate("citizen", "name email phone")
    .populate(
      "assignedOfficer",
      "name email phone role department administrativeArea"
    )
    .populate("assignedBy", "name role")
    .populate("verifiedBy", "name role")
    .populate("rejectedBy", "name role")
    .populate("reviewedBy", "name role")
    .populate("escalatedBy", "name role")
    .populate("inspectionNotes.addedBy", "name role")
    .populate("infoRequests.requestedBy", "name role")
    .populate("timeline.performedBy", "name role");

const buildOfficerMetricsMap = async (officerIds) => {
  if (!officerIds || officerIds.length === 0) return new Map();
  const now = new Date();

  const rows = await Complaint.aggregate([
    { $match: { assignedOfficer: { $in: officerIds } } },
    {
      $group: {
        _id: "$assignedOfficer",
        totalAssigned: { $sum: 1 },
        pendingCount: {
          $sum: { $cond: [{ $eq: ["$status", "Assigned"] }, 1, 0] },
        },
        inProgressCount: {
          $sum: {
            $cond: [
              { $in: ["$status", ["In Progress", "Resolution Submitted", "Reopened"]] },
              1,
              0,
            ],
          },
        },
        resolvedCount: {
          $sum: { $cond: [{ $in: ["$status", RESOLVED_STATUSES] }, 1, 0] },
        },
        escalatedCount: {
          $sum: { $cond: [{ $eq: ["$status", "Escalated"] }, 1, 0] },
        },
        overdueCount: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $ne: ["$dueDate", null] },
                  { $lt: ["$dueDate", now] },
                  { $not: { $in: ["$status", CLOSED_STATUSES] } },
                ],
              },
              1,
              0,
            ],
          },
        },
      },
    },
  ]);

  const map = new Map();
  rows.forEach((row) => map.set(String(row._id), row));
  return map;
};

// ============================================================================
// 1. ADMIN OVERVIEW
// ============================================================================

const getAdminOverview = async (req, res) => {
  try {
    await ensureDefaultDepartments();
    const now = new Date();

    const dueSoonCutoff = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const pendingVerificationStatuses = [
      "Submitted",
      "Under Review",
      "Under Verification",
      "Reopened",
    ];
    const overdueMatch = {
      dueDate: { $ne: null, $lt: now },
      status: { $nin: CLOSED_STATUSES },
    };
    const dueSoonMatch = {
      dueDate: { $ne: null, $gte: now, $lte: dueSoonCutoff },
      status: { $nin: CLOSED_STATUSES },
    };
    const awaitingAssignmentMatch = {
      status: { $nin: CLOSED_STATUSES },
      $or: [
        { status: "Verified" },
        {
          status: { $nin: [...pendingVerificationStatuses, ...CLOSED_STATUSES] },
          assignedOfficer: null,
        },
      ],
    };

    const [
      totalCitizens,
      totalAuthorities,
      activeAuthorities,
      pendingInvitesCount,
      totalDepartments,
      totalComplaints,
      pendingComplaints,
      underVerificationComplaints,
      pendingVerificationCount,
      awaitingAssignmentCount,
      assignedComplaints,
      inProgressComplaints,
      resolvedComplaints,
      rejectedComplaints,
      escalatedComplaints,
      overdueComplaints,
      dueSoonCount,
      recentComplaints,
      overdueQueue,
      dueSoonQueue,
      escalatedQueue,
      pendingVerificationQueue,
      awaitingAssignmentQueue,
      recentAuthorityActivity,
      statusDistribution,
      departmentDistribution,
    ] = await Promise.all([
      User.countDocuments({ role: "citizen" }),
      User.countDocuments({ role: { $in: AUTHORITY_ROLES } }),
      User.countDocuments({ role: { $in: AUTHORITY_ROLES }, accountStatus: "active" }),
      AuthorityInvite.countDocuments({ acceptedAt: null, expiresAt: { $gt: now } }),
      Department.countDocuments({ isActive: true }),
      Complaint.countDocuments({}),
      Complaint.countDocuments({ status: "Submitted" }),
      Complaint.countDocuments({
        status: { $in: ["Under Review", "Under Verification", "Verified"] },
      }),
      Complaint.countDocuments({ status: { $in: pendingVerificationStatuses } }),
      Complaint.countDocuments(awaitingAssignmentMatch),
      Complaint.countDocuments({ status: "Assigned" }),
      Complaint.countDocuments({
        status: { $in: ["In Progress", "Resolution Submitted", "Reopened"] },
      }),
      Complaint.countDocuments({ status: { $in: RESOLVED_STATUSES } }),
      Complaint.countDocuments({ status: "Rejected" }),
      Complaint.countDocuments({ status: "Escalated" }),
      Complaint.countDocuments(overdueMatch),
      Complaint.countDocuments(dueSoonMatch),
      populateAdminComplaint(
        Complaint.find({}).sort({ createdAt: -1 }).limit(6)
      ),
      populateAdminComplaint(
        Complaint.find(overdueMatch).sort({ dueDate: 1 }).limit(10)
      ),
      populateAdminComplaint(
        Complaint.find(dueSoonMatch).sort({ dueDate: 1 }).limit(10)
      ),
      populateAdminComplaint(
        Complaint.find({ status: "Escalated" }).sort({ updatedAt: -1 }).limit(10)
      ),
      populateAdminComplaint(
        Complaint.find({ status: { $in: pendingVerificationStatuses } })
          .sort({ createdAt: -1 })
          .limit(10)
      ),
      populateAdminComplaint(
        Complaint.find(awaitingAssignmentMatch)
          .sort({ createdAt: -1 })
          .limit(10)
      ),
      Complaint.aggregate([
        { $unwind: "$timeline" },
        {
          $match: {
            "timeline.performedByRole": {
              $in: ["admin", "officer", "field_officer", "senior_officer", "district_authority"],
            },
          },
        },
        { $sort: { "timeline.createdAt": -1 } },
        { $limit: 10 },
        {
          $lookup: {
            from: "users",
            localField: "timeline.performedBy",
            foreignField: "_id",
            as: "actor",
          },
        },
        {
          $project: {
            complaintObjectId: "$_id",
            complaintId: 1,
            title: 1,
            action: "$timeline.action",
            description: "$timeline.description",
            performedByRole: "$timeline.performedByRole",
            createdAt: "$timeline.createdAt",
            actorName: { $arrayElemAt: ["$actor.name", 0] },
          },
        },
      ]),
      Complaint.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Complaint.aggregate([
        {
          $group: {
            _id: "$assignedDepartment",
            total: { $sum: 1 },
            resolved: {
              $sum: { $cond: [{ $in: ["$status", RESOLVED_STATUSES] }, 1, 0] },
            },
            escalated: {
              $sum: { $cond: [{ $eq: ["$status", "Escalated"] }, 1, 0] },
            },
          },
        },
        { $sort: { total: -1 } },
      ]),
    ]);

    const actionById = new Map();
    [
      ...escalatedQueue,
      ...overdueQueue,
      ...pendingVerificationQueue,
      ...awaitingAssignmentQueue,
    ].forEach((c) => {
      if (c && !actionById.has(String(c._id))) {
        actionById.set(String(c._id), c);
      }
    });

    const scoreActionPriority = (c) => {
      if (c.status === "Escalated") return 1;
      if (c.dueDate && new Date(c.dueDate) < now) return 2;
      if (pendingVerificationStatuses.includes(c.status)) return 3;
      if (c.status === "Verified" || !c.assignedOfficer) return 4;
      return 5;
    };

    const actionRequiredQueue = Array.from(actionById.values())
      .sort((a, b) => {
        const diff = scoreActionPriority(a) - scoreActionPriority(b);
        if (diff !== 0) return diff;
        return new Date(b.createdAt) - new Date(a.createdAt);
      })
      .slice(0, 12);

    const departmentsWithComplaintsCount = departmentDistribution.filter(
      (d) => d._id && d.total > 0
    ).length;

    return res.status(200).json({
      success: true,
      serverTime: now.toISOString(),
      stats: {
        totalCitizens,
        totalAuthorities,
        activeAuthorities,
        pendingInvitesCount,
        totalDepartments,
        departmentsWithComplaintsCount,
        totalComplaints,
        pendingComplaints,
        underVerificationComplaints,
        pendingVerificationCount,
        awaitingAssignmentCount,
        assignedComplaints,
        inProgressComplaints,
        activeInProgressCount: assignedComplaints + inProgressComplaints,
        resolvedComplaints,
        rejectedComplaints,
        escalatedComplaints,
        overdueComplaints,
        dueSoonCount,
      },
      actionRequiredQueue,
      slaMonitoring: {
        overdueCount: overdueComplaints,
        dueSoonCount,
        escalatedCount: escalatedComplaints,
        overdueQueue,
        dueSoonQueue,
        escalatedQueue,
      },
      recentComplaints,
      recentAuthorityActivity,
      statusDistribution,
      departmentDistribution,
    });
  } catch (error) {
    console.error("Admin overview error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load Admin Dashboard overview.",
    });
  }
};

// ============================================================================
// 2. ADMIN COMPLAINT MANAGEMENT
// ============================================================================

const listAdminComplaints = async (req, res) => {
  try {
    const conditions = [];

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

    const departmentParam = asCleanString(req.query.department);
    if (departmentParam && departmentParam !== "All") {
      conditions.push({
        assignedDepartment: buildExactInsensitiveRegex(departmentParam),
      });
    }

    const areaParam = asCleanString(req.query.administrativeArea);
    if (areaParam) {
      const areaRegex = buildContainsInsensitiveRegex(areaParam);
      conditions.push({
        $or: [{ administrativeArea: areaRegex }, { "location.address": areaRegex }],
      });
    }

    const officerParam = asCleanString(req.query.assignedOfficer);
    if (officerParam && officerParam !== "All") {
      if (officerParam === "unassigned") {
        conditions.push({ assignedOfficer: null });
      } else if (isValidObjectId(officerParam)) {
        conditions.push({ assignedOfficer: officerParam });
      }
    }

    const priorityParam = asCleanString(req.query.priority);
    if (priorityParam && priorityParam !== "All") {
      conditions.push({ priority: priorityParam });
    }

    if (req.query.overdue === "true") {
      conditions.push({
        dueDate: { $ne: null, $lt: new Date() },
        status: { $nin: CLOSED_STATUSES },
      });
    }

    if (req.query.dueSoon === "true") {
      const now = new Date();
      conditions.push({
        dueDate: {
          $ne: null,
          $gte: now,
          $lte: new Date(now.getTime() + 24 * 60 * 60 * 1000),
        },
        status: { $nin: CLOSED_STATUSES },
      });
    }

    if (req.query.pendingVerification === "true") {
      conditions.push({
        status: { $in: ["Submitted", "Under Review", "Under Verification", "Reopened"] },
      });
    }

    if (req.query.awaitingAssignment === "true") {
      conditions.push({
        status: { $nin: CLOSED_STATUSES },
        $or: [
          { status: "Verified" },
          {
            status: { $nin: ["Submitted", "Under Review", "Under Verification", "Reopened", ...CLOSED_STATUSES] },
            assignedOfficer: null,
          },
        ],
      });
    }

    const dateFromParam = asCleanString(req.query.dateFrom);
    const dateToParam = asCleanString(req.query.dateTo);
    if (dateFromParam || dateToParam) {
      const createdFilter = {};
      if (dateFromParam) {
        const from = new Date(dateFromParam);
        if (!Number.isNaN(from.getTime())) createdFilter.$gte = from;
      }
      if (dateToParam) {
        const to = new Date(dateToParam);
        if (!Number.isNaN(to.getTime())) {
          to.setHours(23, 59, 59, 999);
          createdFilter.$lte = to;
        }
      }
      if (Object.keys(createdFilter).length > 0) {
        conditions.push({ createdAt: createdFilter });
      }
    }

    const filter = conditions.length > 0 ? { $and: conditions } : {};
    const { page, limit, skip } = parsePagination(req.query);

    let sortObj = { createdAt: -1 };
    if (req.query.sortBy === "oldest") sortObj = { createdAt: 1 };
    if (req.query.sortBy === "dueDate") sortObj = { dueDate: 1, createdAt: -1 };
    if (req.query.sortBy === "updated") sortObj = { updatedAt: -1 };

    const [complaints, total] = await Promise.all([
      populateAdminComplaint(
        Complaint.find(filter).sort(sortObj).skip(skip).limit(limit)
      ),
      Complaint.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      complaints,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error("Admin list complaints error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load complaints.",
    });
  }
};

const getAdminComplaintDetail = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid complaint ID." });
    }

    const complaint = await populateAdminComplaint(
      Complaint.findById(req.params.id)
    );

    if (!complaint) {
      return res.status(404).json({ success: false, message: "Complaint not found." });
    }

    return res.status(200).json({ success: true, complaint });
  } catch (error) {
    console.error("Admin complaint detail error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to fetch complaint details.",
    });
  }
};

const verifyAdminComplaint = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid complaint ID." });
    }

    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: "Complaint not found." });
    }

    if (
      ![
        "Submitted",
        "Under Review",
        "Under Verification",
        "Reopened",
      ].includes(complaint.status)
    ) {
      return res.status(400).json({
        success: false,
        message: `Cannot verify complaint in "${complaint.status}" status.`,
      });
    }

    const { remarks, priority, department, category } = req.body || {};

    if (priority) {
      if (!PRIORITIES.includes(priority)) {
        return res.status(400).json({ success: false, message: "Invalid priority value." });
      }
      complaint.priority = priority;
    }

    const cleanCategory = asCleanString(category);
    if (cleanCategory) {
      if (!ALLOWED_CATEGORIES.includes(cleanCategory)) {
        return res.status(400).json({ success: false, message: "Invalid category value." });
      }
      complaint.category = cleanCategory;
    }

    const cleanDept = asCleanString(department);
    if (cleanDept) {
      if (cleanDept.length > 120) {
        return res.status(400).json({ success: false, message: "Department name exceeds allowed length." });
      }
      const deptDoc = await Department.findOne({ name: cleanDept });
      if (deptDoc && !deptDoc.isActive) {
        return res.status(400).json({ success: false, message: "Cannot route complaints to a deactivated department." });
      }
      complaint.assignedDepartment = cleanDept;
    }

    const cleanRemarks = asCleanString(remarks);
    if (cleanRemarks.length > 1000) {
      return res.status(400).json({ success: false, message: "Verification remarks cannot exceed 1000 characters." });
    }

    complaint.status = "Verified";
    complaint.verifiedBy = req.user._id;
    complaint.verifiedAt = new Date();
    complaint.timeline.push({
      action: "Complaint Verified",
      description:
        cleanRemarks ||
        `Verified by Platform Admin (${req.user.name}) and queued for assignment.`,
      performedBy: req.user._id,
      performedByRole: "admin",
    });

    await complaint.save();
    await createAndDispatchNotification({
      recipientId: complaint.citizen,
      complaint,
      title: `Complaint Verified: ${complaint.complaintId}`,
      message: `Your complaint "${complaint.title}" has been verified and queued under ${complaint.assignedDepartment}.`,
      notificationType: "complaint_verified",
      deduplicationKey: `adm_verify:${complaint._id}:${complaint.timeline.length}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailStatusUpdates",
      emailConfig: {
        subject: `[NagrikX] Complaint Verified — ${complaint.complaintId}`,
        heading: "Your Complaint Was Verified",
        summary: `Your complaint ${complaint.complaintId} ("${complaint.title}") has been verified by administration and routed to ${complaint.assignedDepartment}.`,
      },
    });
    const updated = await populateAdminComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: "Complaint verified successfully.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Verify complaint error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to verify complaint.",
    });
  }
};

const rejectAdminComplaint = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid complaint ID." });
    }

    const { reason } = req.body || {};
    if (typeof reason !== "string" || reason.trim().length < 5) {
      return res.status(400).json({
        success: false,
        message: "A rejection reason of at least 5 characters is required.",
      });
    }

    const cleanReason = reason.trim();
    if (cleanReason.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Rejection reason cannot exceed 1000 characters.",
      });
    }

    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: "Complaint not found." });
    }

    if (CLOSED_STATUSES.includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot reject a complaint already in "${complaint.status}" status.`,
      });
    }

    complaint.status = "Rejected";
    complaint.rejectedBy = req.user._id;
    complaint.rejectedAt = new Date();
    complaint.rejectionReason = cleanReason;
    complaint.timeline.push({
      action: "Complaint Rejected",
      description: cleanReason,
      performedBy: req.user._id,
      performedByRole: "admin",
    });

    await complaint.save();
    await createAndDispatchNotification({
      recipientId: complaint.citizen,
      complaint,
      title: `Complaint Rejected: ${complaint.complaintId}`,
      message: `Your complaint "${complaint.title}" was rejected. Reason: ${cleanReason}`,
      notificationType: "complaint_rejected",
      deduplicationKey: `adm_reject:${complaint._id}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailStatusUpdates",
      emailConfig: {
        subject: `[NagrikX] Complaint Status Update — ${complaint.complaintId}`,
        heading: "Complaint Rejected",
        summary: `Your complaint ${complaint.complaintId} ("${complaint.title}") was rejected during review. Reason: ${cleanReason}`,
      },
    });
    const updated = await populateAdminComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: "Complaint rejected with reason.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Reject complaint error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to reject complaint.",
    });
  }
};

const assignAdminComplaint = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid complaint ID." });
    }

    const { department, officerId, priority, dueDate, remarks } = req.body || {};
    if (!department && !officerId) {
      return res.status(400).json({
        success: false,
        message: "Select a department or an authority to assign.",
      });
    }

    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: "Complaint not found." });
    }

    if (CLOSED_STATUSES.includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot assign or reassign a closed complaint.",
      });
    }

    let targetOfficer = null;
    if (officerId) {
      if (!isValidObjectId(officerId)) {
        return res.status(400).json({ success: false, message: "Invalid authority ID." });
      }
      targetOfficer = await User.findOne({
        _id: officerId,
        role: { $in: AUTHORITY_ROLES },
        accountStatus: "active",
      });
      if (!targetOfficer) {
        return res.status(400).json({
          success: false,
          message: "Selected authority must be an active authority account.",
        });
      }
    }

    if (department && String(department).trim()) {
      const cleanDept = String(department).trim();
      const deptDoc = await Department.findOne({ name: cleanDept });
      if (deptDoc && !deptDoc.isActive) {
        return res.status(400).json({
          success: false,
          message: "Cannot assign complaints to a deactivated department.",
        });
      }
      complaint.assignedDepartment = cleanDept;
    } else if (targetOfficer?.department) {
      complaint.assignedDepartment = targetOfficer.department;
    }

    if (priority) {
      if (!PRIORITIES.includes(priority)) {
        return res.status(400).json({ success: false, message: "Invalid priority value." });
      }
      complaint.priority = priority;
    }

    if (dueDate) {
      const parsedDue = new Date(dueDate);
      if (Number.isNaN(parsedDue.getTime())) {
        return res.status(400).json({ success: false, message: "Invalid due date." });
      }
      complaint.dueDate = parsedDue;
    } else if (!complaint.dueDate && complaint.assignedDepartment) {
      const deptForSla = await Department.findOne({ name: complaint.assignedDepartment });
      if (deptForSla?.slaHours) {
        complaint.dueDate = new Date(Date.now() + deptForSla.slaHours * 3600 * 1000);
      }
    }

    const hadOfficer = Boolean(complaint.assignedOfficer);
    if (targetOfficer) {
      complaint.assignedOfficer = targetOfficer._id;
      complaint.assignedBy = req.user._id;
      complaint.assignedAt = new Date();
      complaint.status = "Assigned";
      if (!complaint.administrativeArea && targetOfficer.administrativeArea) {
        complaint.administrativeArea = targetOfficer.administrativeArea;
      }
    }

    const customRemarks = typeof remarks === "string" ? remarks.trim() : "";
    const description = targetOfficer
      ? `${hadOfficer ? "Reassigned" : "Assigned"} by Admin to ${targetOfficer.name} (${complaint.assignedDepartment}).${customRemarks ? ` Note: ${customRemarks}` : ""}`
      : `Routed by Admin to ${complaint.assignedDepartment}.${customRemarks ? ` Note: ${customRemarks}` : ""}`;

    complaint.timeline.push({
      action: targetOfficer
        ? hadOfficer
          ? "Complaint Reassigned"
          : "Complaint Assigned"
        : "Department Routed",
      description,
      performedBy: req.user._id,
      performedByRole: "admin",
    });

    await complaint.save();
    if (targetOfficer) {
      await createAndDispatchNotification({
        recipientUser: targetOfficer,
        complaint,
        title: `${hadOfficer ? "Complaint Reassigned" : "New Assignment"}: ${complaint.complaintId}`,
        message: `Admin assigned "${complaint.title}" (${complaint.assignedDepartment}) to you.`,
        notificationType: hadOfficer ? "complaint_reassigned" : "complaint_assigned",
        deduplicationKey: `adm_assign_off:${complaint._id}:${targetOfficer._id}:${complaint.timeline.length}`,
        actionRoute:
          targetOfficer.role === "senior_officer"
            ? "Jurisdiction Queue"
            : targetOfficer.role === "district_authority"
              ? "District Complaints"
              : "My Assignments",
        preferenceKey: "emailAssignments",
        emailConfig: {
          subject: `[NagrikX] Complaint Assigned — ${complaint.complaintId}`,
          heading: hadOfficer ? "Complaint Reassigned to You" : "New Complaint Assigned",
          summary: `Platform Admin assigned complaint ${complaint.complaintId} ("${complaint.title}") to you.`,
        },
      });
    }
    await createAndDispatchNotification({
      recipientId: complaint.citizen,
      complaint,
      title: `Department Assignment Update: ${complaint.complaintId}`,
      message: targetOfficer
        ? `Your complaint "${complaint.title}" has been assigned to ${complaint.assignedDepartment}.`
        : `Your complaint "${complaint.title}" has been routed to ${complaint.assignedDepartment}.`,
      notificationType: "complaint_assigned",
      deduplicationKey: `adm_assign_cit:${complaint._id}:${complaint.timeline.length}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailAssignments",
      emailConfig: {
        subject: `[NagrikX] Assignment Update — ${complaint.complaintId}`,
        heading: "Complaint Assigned",
        summary: `Your complaint ${complaint.complaintId} has been assigned under ${complaint.assignedDepartment}.`,
      },
    });
    const updated = await populateAdminComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: targetOfficer
        ? `Complaint assigned to ${targetOfficer.name}.`
        : `Complaint routed to ${complaint.assignedDepartment}.`,
      complaint: updated,
    });
  } catch (error) {
    console.error("Admin assign complaint error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to assign complaint.",
    });
  }
};

const updateAdminComplaintPriority = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid complaint ID." });
    }

    const { priority, dueDate } = req.body || {};
    if (!priority && !dueDate) {
      return res.status(400).json({
        success: false,
        message: "Provide a priority or due date to update.",
      });
    }

    if (priority && !PRIORITIES.includes(priority)) {
      return res.status(400).json({ success: false, message: "Invalid priority value." });
    }

    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: "Complaint not found." });
    }

    if (CLOSED_STATUSES.includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot update priority on a closed complaint.",
      });
    }

    const changes = [];
    if (priority && priority !== complaint.priority) {
      complaint.priority = priority;
      changes.push(`priority set to ${priority}`);
    }

    if (dueDate) {
      const parsedDue = new Date(dueDate);
      if (Number.isNaN(parsedDue.getTime())) {
        return res.status(400).json({ success: false, message: "Invalid due date." });
      }
      complaint.dueDate = parsedDue;
      changes.push(`due date set to ${parsedDue.toISOString().slice(0, 10)}`);
    }

    if (changes.length > 0) {
      complaint.timeline.push({
        action: "Priority & SLA Updated",
        description: `Admin updated ${changes.join(" and ")}.`,
        performedBy: req.user._id,
        performedByRole: "admin",
      });
    }

    await complaint.save();
    const updated = await populateAdminComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: "Priority and SLA deadline updated.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Admin update priority error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update complaint priority.",
    });
  }
};

const escalateAdminComplaint = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid complaint ID." });
    }

    const { reason } = req.body || {};
    if (typeof reason !== "string" || reason.trim().length < 5) {
      return res.status(400).json({
        success: false,
        message: "An escalation reason of at least 5 characters is required.",
      });
    }

    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: "Complaint not found." });
    }

    if (CLOSED_STATUSES.includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot escalate a closed complaint.",
      });
    }

    const cleanReason = reason.trim();
    if (cleanReason.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Escalation reason cannot exceed 1000 characters.",
      });
    }
    complaint.status = "Escalated";
    complaint.escalationLevel = (complaint.escalationLevel || 0) + 1;
    complaint.escalatedBy = req.user._id;
    complaint.escalatedAt = new Date();
    complaint.escalationReason = cleanReason;
    complaint.timeline.push({
      action: "Escalated by Admin",
      description: cleanReason,
      performedBy: req.user._id,
      performedByRole: "admin",
    });

    await complaint.save();
    const escalateTargets = [
      ...(complaint.assignedOfficer ? [complaint.assignedOfficer] : []),
      ...(await findDistrictAuthorities(complaint)),
    ];
    await notifyUsers(escalateTargets, () => ({
      complaint,
      title: `Escalated by Admin: ${complaint.complaintId}`,
      message: `Platform Admin escalated "${complaint.title}": ${cleanReason}`,
      notificationType: "complaint_escalated",
      deduplicationKey: `adm_esc_auth:${complaint._id}:L${complaint.escalationLevel}`,
      actionRoute: "Escalations & High Priority",
      preferenceKey: "emailEscalations",
      emailConfig: {
        subject: `[NagrikX] Admin Escalation — ${complaint.complaintId}`,
        heading: "Complaint Escalated by Administration",
        summary: `Complaint ${complaint.complaintId} was escalated by Platform Admin: ${cleanReason}`,
      },
    }));
    await createAndDispatchNotification({
      recipientId: complaint.citizen,
      complaint,
      title: `Complaint Escalated: ${complaint.complaintId}`,
      message: `Your complaint "${complaint.title}" was escalated by Administration for priority handling.`,
      notificationType: "complaint_escalated",
      deduplicationKey: `adm_esc_cit:${complaint._id}:L${complaint.escalationLevel}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailEscalations",
    });
    const updated = await populateAdminComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: "Complaint escalated successfully.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Admin escalate error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to escalate complaint.",
    });
  }
};

// ============================================================================
// 3. AUTHORITY MANAGEMENT
// ============================================================================

const listAdminAuthorities = async (req, res) => {
  try {
    const conditions = [{ role: { $in: AUTHORITY_ROLES } }];

    const searchParam = asCleanString(req.query.search);
    if (searchParam) {
      const regex = buildContainsInsensitiveRegex(searchParam);
      conditions.push({ $or: [{ name: regex }, { email: regex }] });
    }

    const roleParam = asCleanString(req.query.role);
    if (roleParam && roleParam !== "All" && AUTHORITY_ROLES.includes(roleParam)) {
      conditions.push({ role: roleParam });
    }

    const deptParam = asCleanString(req.query.department);
    if (deptParam && deptParam !== "All") {
      conditions.push({
        department: buildExactInsensitiveRegex(deptParam),
      });
    }

    const areaParam = asCleanString(req.query.administrativeArea);
    if (areaParam) {
      conditions.push({
        administrativeArea: buildContainsInsensitiveRegex(areaParam),
      });
    }

    const statusParam = asCleanString(req.query.accountStatus);
    if (statusParam && ["active", "inactive"].includes(statusParam)) {
      conditions.push({ accountStatus: statusParam });
    }

    const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };
    const { page, limit, skip } = parsePagination(req.query);

    const [authorities, total] = await Promise.all([
      User.find(filter)
        .select("-password")
        .populate("reportsTo", "name email role department")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(filter),
    ]);

    const metricsMap = await buildOfficerMetricsMap(authorities.map((a) => a._id));
    const enriched = authorities.map((auth) => {
      const m = metricsMap.get(String(auth._id)) || {};
      const assigned = m.totalAssigned || 0;
      const resolved = m.resolvedCount || 0;
      return {
        ...auth,
        id: auth._id,
        metrics: {
          totalAssigned: assigned,
          pendingCount: m.pendingCount || 0,
          inProgressCount: m.inProgressCount || 0,
          resolvedCount: resolved,
          escalatedCount: m.escalatedCount || 0,
          overdueCount: m.overdueCount || 0,
          resolutionRate: assigned > 0 ? Math.round((resolved / assigned) * 100) : 0,
        },
      };
    });

    return res.status(200).json({
      success: true,
      authorities: enriched,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    console.error("List authorities error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load authorities.",
    });
  }
};

const listSupervisors = async (req, res) => {
  try {
    const supervisors = await User.find({
      role: { $in: SUPERVISOR_ROLES },
      accountStatus: "active",
    })
      .select("name email role department administrativeArea")
      .sort({ role: 1, name: 1 })
      .lean();

    return res.status(200).json({
      success: true,
      supervisors: supervisors.map((s) => ({ ...s, id: s._id })),
    });
  } catch (error) {
    console.error("List supervisors error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load supervisor options.",
    });
  }
};

const getAdminAuthorityDetail = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid authority ID." });
    }

    const authority = await User.findOne({
      _id: req.params.id,
      role: { $in: AUTHORITY_ROLES },
    })
      .select("-password")
      .populate("reportsTo", "name email role department")
      .lean();

    if (!authority) {
      return res.status(404).json({ success: false, message: "Authority not found." });
    }

    const [metricsMap, directReports, recentAssignments] = await Promise.all([
      buildOfficerMetricsMap([authority._id]),
      User.find({ reportsTo: authority._id })
        .select("name email role department administrativeArea accountStatus")
        .lean(),
      Complaint.find({ assignedOfficer: authority._id })
        .select("complaintId title status priority dueDate updatedAt")
        .sort({ updatedAt: -1 })
        .limit(8)
        .lean(),
    ]);

    const m = metricsMap.get(String(authority._id)) || {};
    const assigned = m.totalAssigned || 0;
    const resolved = m.resolvedCount || 0;

    return res.status(200).json({
      success: true,
      authority: {
        ...authority,
        id: authority._id,
        metrics: {
          totalAssigned: assigned,
          pendingCount: m.pendingCount || 0,
          inProgressCount: m.inProgressCount || 0,
          resolvedCount: resolved,
          escalatedCount: m.escalatedCount || 0,
          overdueCount: m.overdueCount || 0,
          resolutionRate: assigned > 0 ? Math.round((resolved / assigned) * 100) : 0,
        },
        directReports,
        recentAssignments,
      },
    });
  } catch (error) {
    console.error("Get authority detail error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to fetch authority profile.",
    });
  }
};

const updateAdminAuthority = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid authority ID." });
    }

    const authority = await User.findById(req.params.id).select("-password");
    if (!authority || !AUTHORITY_ROLES.includes(authority.role)) {
      return res.status(404).json({
        success: false,
        message: "Authority account not found.",
      });
    }

    const { name, phone, role, department, administrativeArea, reportsTo } =
      req.body || {};

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim() || name.trim().length > 100) {
        return res.status(400).json({ success: false, message: "Valid name is required." });
      }
      authority.name = name.trim();
    }

    if (phone !== undefined) {
      if (typeof phone !== "string" || !phone.trim() || phone.trim().length > 20) {
        return res.status(400).json({ success: false, message: "Valid phone number is required." });
      }
      authority.phone = phone.trim();
    }

    if (role !== undefined) {
      if (!EDITABLE_AUTHORITY_ROLES.includes(role)) {
        return res.status(400).json({
          success: false,
          message: "Role must be field_officer, senior_officer, or district_authority.",
        });
      }
      authority.role = role;
    }

    if (department !== undefined) {
      if (typeof department !== "string" || !department.trim() || department.trim().length > 120) {
        return res.status(400).json({ success: false, message: "Valid department is required." });
      }
      authority.department = department.trim();
    }

    if (administrativeArea !== undefined) {
      if (
        typeof administrativeArea !== "string" ||
        !administrativeArea.trim() ||
        administrativeArea.trim().length > 150
      ) {
        return res.status(400).json({
          success: false,
          message: "Valid administrative area is required.",
        });
      }
      authority.administrativeArea = administrativeArea.trim();
    }

    if (reportsTo !== undefined) {
      if (reportsTo === null || reportsTo === "") {
        authority.reportsTo = null;
      } else {
        if (!isValidObjectId(reportsTo)) {
          return res.status(400).json({ success: false, message: "Invalid supervisor ID." });
        }
        if (String(reportsTo) === String(authority._id)) {
          return res.status(400).json({
            success: false,
            message: "An authority cannot report to themselves.",
          });
        }

        const supervisor = await User.findOne({
          _id: reportsTo,
          accountStatus: "active",
          role: { $in: SUPERVISOR_ROLES },
        }).select("_id reportsTo");

        if (!supervisor) {
          return res.status(400).json({
            success: false,
            message: "Supervisor must be an active Senior Officer, District Authority, or Admin.",
          });
        }

        // Prevent circular reporting chains
        const visited = new Set([String(authority._id)]);
        let cursor = supervisor;
        let depth = 0;
        while (cursor && depth < 20) {
          if (visited.has(String(cursor._id))) {
            return res.status(400).json({
              success: false,
              message: "Circular reporting relationship is not permitted.",
            });
          }
          visited.add(String(cursor._id));
          cursor = cursor.reportsTo
            ? await User.findById(cursor.reportsTo).select("_id reportsTo")
            : null;
          depth += 1;
        }

        authority.reportsTo = supervisor._id;
      }
    }

    await authority.save();

    if (authority.department) {
      await Department.updateMany(
        { assignedAuthorities: authority._id, name: { $ne: authority.department } },
        { $pull: { assignedAuthorities: authority._id } }
      );
      await Department.updateOne(
        { name: authority.department },
        { $addToSet: { assignedAuthorities: authority._id } }
      );
    }

    const updated = await User.findById(authority._id)
      .select("-password")
      .populate("reportsTo", "name email role department");

    return res.status(200).json({
      success: true,
      message: "Authority profile updated successfully.",
      authority: updated,
    });
  } catch (error) {
    console.error("Update authority error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update authority details.",
    });
  }
};

const toggleAdminAuthorityStatus = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid authority ID." });
    }

    const { accountStatus } = req.body || {};
    if (!["active", "inactive"].includes(accountStatus)) {
      return res.status(400).json({
        success: false,
        message: "Account status must be 'active' or 'inactive'.",
      });
    }

    if (String(req.params.id) === String(req.user._id)) {
      return res.status(400).json({
        success: false,
        message: "You cannot deactivate or modify your own administrator status.",
      });
    }

    const target = await User.findById(req.params.id).select("-password");
    if (!target) {
      return res.status(404).json({ success: false, message: "Account not found." });
    }

    if (target.role === "admin" || !AUTHORITY_ROLES.includes(target.role)) {
      return res.status(403).json({
        success: false,
        message: "Only non-admin authority accounts can be updated here.",
      });
    }

    target.accountStatus = accountStatus;
    await target.save();

    return res.status(200).json({
      success: true,
      message: `Authority account ${accountStatus === "active" ? "activated" : "deactivated"}.`,
      authority: target,
    });
  } catch (error) {
    console.error("Toggle authority status error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update authority account status.",
    });
  }
};

// ============================================================================
// 4. DEPARTMENT MANAGEMENT
// ============================================================================

const listAdminDepartments = async (req, res) => {
  try {
    await ensureDefaultDepartments();

    const filter = {};
    const searchParam = asCleanString(req.query.search);
    if (searchParam) {
      const regex = buildContainsInsensitiveRegex(searchParam);
      filter.$or = [{ name: regex }, { code: regex }, { description: regex }];
    }
    if (req.query.isActive === "true") filter.isActive = true;
    if (req.query.isActive === "false") filter.isActive = false;

    const [departments, complaintStats] = await Promise.all([
      Department.find(filter)
        .populate(
          "assignedAuthorities",
          "name email role administrativeArea accountStatus"
        )
        .sort({ isActive: -1, name: 1 })
        .lean(),
      Complaint.aggregate([
        {
          $group: {
            _id: "$assignedDepartment",
            totalComplaints: { $sum: 1 },
            pendingComplaints: {
              $sum: {
                $cond: [
                  {
                    $in: [
                      "$status",
                      ["Submitted", "Under Review", "Under Verification", "Verified", "Assigned"],
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            inProgressComplaints: {
              $sum: {
                $cond: [
                  { $in: ["$status", ["In Progress", "Resolution Submitted", "Reopened"]] },
                  1,
                  0,
                ],
              },
            },
            resolvedComplaints: {
              $sum: { $cond: [{ $in: ["$status", RESOLVED_STATUSES] }, 1, 0] },
            },
            escalatedComplaints: {
              $sum: { $cond: [{ $eq: ["$status", "Escalated"] }, 1, 0] },
            },
          },
        },
      ]),
    ]);

    const statsByName = new Map();
    complaintStats.forEach((row) => statsByName.set(row._id, row));

    const enriched = departments.map((dept) => {
      const s = statsByName.get(dept.name) || {};
      const total = s.totalComplaints || 0;
      const resolved = s.resolvedComplaints || 0;
      return {
        ...dept,
        id: dept._id,
        stats: {
          totalComplaints: total,
          pendingComplaints: s.pendingComplaints || 0,
          inProgressComplaints: s.inProgressComplaints || 0,
          resolvedComplaints: resolved,
          escalatedComplaints: s.escalatedComplaints || 0,
          resolutionRate: total > 0 ? Math.round((resolved / total) * 100) : 0,
        },
      };
    });

    return res.status(200).json({
      success: true,
      departments: enriched,
    });
  } catch (error) {
    console.error("List departments error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load departments.",
    });
  }
};

const createAdminDepartment = async (req, res) => {
  try {
    await ensureDefaultDepartments();
    const {
      name,
      code,
      description,
      responsibilities,
      mappedCategories,
      administrativeArea,
      slaHours,
      assignedAuthorities,
    } = req.body || {};

    if (typeof name !== "string" || !name.trim() || typeof code !== "string" || !code.trim()) {
      return res.status(400).json({
        success: false,
        message: "Department name and code are required.",
      });
    }

    const cleanName = name.trim();
    const cleanCode = code.trim().toUpperCase();

    if (cleanName.length > 120 || cleanCode.length > 20) {
      return res.status(400).json({
        success: false,
        message: "Department name or code exceeds allowed length.",
      });
    }

    const existing = await Department.findOne({
      $or: [
        { name: buildExactInsensitiveRegex(cleanName) },
        { code: cleanCode },
      ],
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        message: "A department with this name or code already exists.",
      });
    }

    const parsedSla = slaHours !== undefined ? Number(slaHours) : 72;
    if (!Number.isFinite(parsedSla) || parsedSla < 1 || parsedSla > 8760) {
      return res.status(400).json({
        success: false,
        message: "SLA duration must be between 1 and 8760 hours.",
      });
    }

    let validAuthorityIds = [];
    if (Array.isArray(assignedAuthorities) && assignedAuthorities.length > 0) {
      const validIds = assignedAuthorities.filter(isValidObjectId);
      const foundUsers = await User.find({
        _id: { $in: validIds },
        role: { $in: AUTHORITY_ROLES },
      }).select("_id");
      validAuthorityIds = foundUsers.map((u) => u._id);
    }

    const department = await Department.create({
      name: cleanName,
      code: cleanCode,
      description: typeof description === "string" ? description.trim() : "",
      responsibilities: parseStringList(responsibilities),
      mappedCategories: parseStringList(mappedCategories),
      administrativeArea:
        typeof administrativeArea === "string" && administrativeArea.trim()
          ? administrativeArea.trim()
          : "All Areas",
      slaHours: parsedSla,
      assignedAuthorities: validAuthorityIds,
      isActive: true,
    });

    if (validAuthorityIds.length > 0) {
      await User.updateMany(
        { _id: { $in: validAuthorityIds } },
        { $set: { department: cleanName } }
      );
    }

    const populated = await Department.findById(department._id).populate(
      "assignedAuthorities",
      "name email role administrativeArea accountStatus"
    );

    return res.status(201).json({
      success: true,
      message: "Department created successfully.",
      department: populated,
    });
  } catch (error) {
    console.error("Create department error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to create department.",
    });
  }
};

const updateAdminDepartment = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid department ID." });
    }

    const department = await Department.findById(req.params.id);
    if (!department) {
      return res.status(404).json({ success: false, message: "Department not found." });
    }

    const {
      name,
      code,
      description,
      responsibilities,
      mappedCategories,
      administrativeArea,
      slaHours,
      assignedAuthorities,
    } = req.body || {};

    const previousName = department.name;

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim() || name.trim().length > 120) {
        return res.status(400).json({ success: false, message: "Invalid department name." });
      }
      const cleanName = name.trim();
      const dupName = await Department.findOne({
        _id: { $ne: department._id },
        name: buildExactInsensitiveRegex(cleanName),
      });
      if (dupName) {
        return res.status(409).json({
          success: false,
          message: "Another department already uses this name.",
        });
      }
      department.name = cleanName;
    }

    if (code !== undefined) {
      if (typeof code !== "string" || !code.trim() || code.trim().length > 20) {
        return res.status(400).json({ success: false, message: "Invalid department code." });
      }
      const cleanCode = code.trim().toUpperCase();
      const dupCode = await Department.findOne({
        _id: { $ne: department._id },
        code: cleanCode,
      });
      if (dupCode) {
        return res.status(409).json({
          success: false,
          message: "Another department already uses this code.",
        });
      }
      department.code = cleanCode;
    }

    if (description !== undefined && typeof description === "string") {
      department.description = description.trim();
    }
    if (responsibilities !== undefined) {
      department.responsibilities = parseStringList(responsibilities);
    }
    if (mappedCategories !== undefined) {
      department.mappedCategories = parseStringList(mappedCategories);
    }
    if (administrativeArea !== undefined && typeof administrativeArea === "string") {
      department.administrativeArea = administrativeArea.trim() || "All Areas";
    }
    if (slaHours !== undefined) {
      const parsedSla = Number(slaHours);
      if (!Number.isFinite(parsedSla) || parsedSla < 1 || parsedSla > 8760) {
        return res.status(400).json({
          success: false,
          message: "SLA duration must be between 1 and 8760 hours.",
        });
      }
      department.slaHours = parsedSla;
    }

    if (Array.isArray(assignedAuthorities)) {
      const validIds = assignedAuthorities.filter(isValidObjectId);
      const foundUsers = await User.find({
        _id: { $in: validIds },
        role: { $in: AUTHORITY_ROLES },
      }).select("_id");
      department.assignedAuthorities = foundUsers.map((u) => u._id);

      if (department.assignedAuthorities.length > 0) {
        await User.updateMany(
          { _id: { $in: department.assignedAuthorities } },
          { $set: { department: department.name } }
        );
      }
    }

    await department.save();

    // Keep existing complaints and officers consistent if department name changed
    if (previousName !== department.name) {
      await Promise.all([
        Complaint.updateMany(
          { assignedDepartment: previousName },
          { $set: { assignedDepartment: department.name } }
        ),
        User.updateMany(
          { department: previousName, role: { $in: AUTHORITY_ROLES } },
          { $set: { department: department.name } }
        ),
      ]);
    }

    const populated = await Department.findById(department._id).populate(
      "assignedAuthorities",
      "name email role administrativeArea accountStatus"
    );

    return res.status(200).json({
      success: true,
      message: "Department updated successfully.",
      department: populated,
    });
  } catch (error) {
    console.error("Update department error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update department.",
    });
  }
};

const toggleAdminDepartmentStatus = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid department ID." });
    }

    const { isActive } = req.body || {};
    if (typeof isActive !== "boolean") {
      return res.status(400).json({
        success: false,
        message: "isActive must be true or false.",
      });
    }

    const department = await Department.findByIdAndUpdate(
      req.params.id,
      { $set: { isActive } },
      { new: true }
    ).populate(
      "assignedAuthorities",
      "name email role administrativeArea accountStatus"
    );

    if (!department) {
      return res.status(404).json({ success: false, message: "Department not found." });
    }

    return res.status(200).json({
      success: true,
      message: `Department ${isActive ? "activated" : "deactivated"} safely.`,
      department,
    });
  } catch (error) {
    console.error("Toggle department status error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update department status.",
    });
  }
};

const recommendAdminComplaintRouting = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid complaint ID." });
    }

    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) {
      return res.status(404).json({ success: false, message: "Complaint not found." });
    }

    const result = await analyzeComplaintSubmission({
      title: complaint.title,
      description: complaint.description,
      category: complaint.category,
      location: complaint.location?.address || "",
      administrativeArea: complaint.administrativeArea || "",
      latitude: complaint.location?.coordinates?.latitude ?? null,
      longitude: complaint.location?.coordinates?.longitude ?? null,
      excludeComplaintId: complaint._id,
    });

    if (result.ai.available) {
      complaint.aiMetadata = {
        aiAnalyzed: true,
        provider: result.ai.provider || "",
        model: result.ai.model || "",
        suggestedCategory: result.ai.suggestedCategory || "",
        categoryConfidence: result.ai.categoryConfidence,
        categoryReason: result.ai.categoryReason || "",
        recommendedDepartment: result.ai.recommendedDepartment || "",
        departmentConfidence: result.ai.departmentConfidence,
        departmentReason: result.ai.departmentReason || "",
        citizenOverrodeCategory: complaint.category !== result.ai.suggestedCategory,
        citizenOverrodeDepartment:
          complaint.assignedDepartment !== result.ai.recommendedDepartment,
        duplicateCheckMethod: result.duplicateCheck.detectionMethod,
        duplicateFlaggedCount: result.duplicateCheck.potentialDuplicates.length,
        analyzedAt: new Date(),
      };
      await complaint.save();
    }

    const updated = await populateAdminComplaint(Complaint.findById(complaint._id));
    return res.status(200).json({
      success: true,
      ...result,
      complaint: updated,
    });
  } catch (error) {
    console.error("Admin AI recommend error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Unable to generate complaint routing analysis.",
    });
  }
};

// ============================================================================
// VERIFIED AUTHORITY CONTACTS MANAGEMENT
// ============================================================================

const listAdminAuthorityContacts = async (req, res) => {
  try {
    const query = {};
    const dept = asCleanString(req.query.department);
    const search = asCleanString(req.query.search);
    const verificationStatus = asCleanString(req.query.verificationStatus);

    if (dept && dept !== "All") {
      query.department = buildExactInsensitiveRegex(dept);
    }
    if (verificationStatus && ["verified", "pending", "unverified"].includes(verificationStatus)) {
      query.verificationStatus = verificationStatus;
    }
    if (search) {
      const rx = buildContainsInsensitiveRegex(search);
      query.$or = [
        { name: rx },
        { designation: rx },
        { email: rx },
        { ward: rx },
        { locality: rx },
        { administrativeArea: rx },
      ];
    }

    const contacts = await AuthorityContact.find(query)
      .populate("verifiedBy", "name email")
      .populate("linkedOfficer", "name email role")
      .sort({ department: 1, administrativeArea: 1, name: 1 })
      .lean();

    return res.status(200).json({ success: true, contacts });
  } catch (error) {
    console.error("List authority contacts error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load authority contacts.",
    });
  }
};

const createAdminAuthorityContact = async (req, res) => {
  try {
    const {
      name,
      designation,
      department,
      phone,
      email,
      ward,
      locality,
      administrativeArea,
      latitude,
      longitude,
      verificationStatus,
      isActive,
    } = req.body || {};

    const cleanName = asCleanString(name);
    const cleanDesignation = asCleanString(designation);
    const cleanDept = asCleanString(department);
    const cleanPhone = asCleanString(phone);
    const cleanEmail = asCleanString(email).toLowerCase();
    const cleanArea = asCleanString(administrativeArea);

    if (!cleanName || !cleanDesignation || !cleanDept || !cleanArea) {
      return res.status(400).json({
        success: false,
        message: "Name, designation, department, and jurisdiction are required.",
      });
    }

    if (!cleanPhone && !cleanEmail) {
      return res.status(400).json({
        success: false,
        message: "Provide at least an official phone number or an official email address.",
      });
    }

    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: "Enter a valid official email address." });
    }
    if (cleanPhone && !/^[+\d][\d\s-]{2,20}$/.test(cleanPhone)) {
      return res.status(400).json({ success: false, message: "Enter a valid phone or helpline number." });
    }

    const parsedLat = latitude !== undefined && latitude !== "" && latitude !== null ? Number(latitude) : null;
    const parsedLng = longitude !== undefined && longitude !== "" && longitude !== null ? Number(longitude) : null;

    const statusVal = ["verified", "pending", "unverified"].includes(verificationStatus)
      ? verificationStatus
      : "verified";

    const contact = await AuthorityContact.create({
      name: cleanName.slice(0, 120),
      designation: cleanDesignation.slice(0, 120),
      department: cleanDept.slice(0, 120),
      phone: cleanPhone.slice(0, 25),
      email: cleanEmail.slice(0, 180),
      ward: asCleanString(ward).slice(0, 120),
      locality: asCleanString(locality).slice(0, 150),
      administrativeArea: cleanArea.slice(0, 150),
      coordinates: {
        latitude: Number.isFinite(parsedLat) ? parsedLat : null,
        longitude: Number.isFinite(parsedLng) ? parsedLng : null,
      },
      isActive: isActive !== false,
      verificationStatus: statusVal,
      verifiedBy: statusVal === "verified" ? req.user._id : null,
      verifiedAt: statusVal === "verified" ? new Date() : null,
    });

    return res.status(201).json({
      success: true,
      message: "Verified authority contact saved.",
      contact,
    });
  } catch (error) {
    console.error("Create authority contact error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to create authority contact.",
    });
  }
};

const updateAdminAuthorityContact = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid contact ID." });
    }

    const contact = await AuthorityContact.findById(req.params.id);
    if (!contact) {
      return res.status(404).json({ success: false, message: "Authority contact not found." });
    }

    const {
      name,
      designation,
      department,
      phone,
      email,
      ward,
      locality,
      administrativeArea,
      latitude,
      longitude,
      verificationStatus,
      isActive,
    } = req.body || {};

    if (name !== undefined && asCleanString(name)) contact.name = asCleanString(name).slice(0, 120);
    if (designation !== undefined && asCleanString(designation)) contact.designation = asCleanString(designation).slice(0, 120);
    if (department !== undefined && asCleanString(department)) contact.department = asCleanString(department).slice(0, 120);
    if (phone !== undefined) {
      const cleanPhone = asCleanString(phone);
      if (cleanPhone && !/^[+\d][\d\s-]{2,20}$/.test(cleanPhone)) {
        return res.status(400).json({ success: false, message: "Invalid phone or helpline number." });
      }
      contact.phone = cleanPhone.slice(0, 25);
    }
    if (email !== undefined) {
      const cleanEmail = asCleanString(email).toLowerCase();
      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ success: false, message: "Invalid email address." });
      }
      contact.email = cleanEmail.slice(0, 180);
    }
    if (!contact.phone && !contact.email) {
      return res.status(400).json({
        success: false,
        message: "Contact must keep at least a phone number or an email address.",
      });
    }
    if (ward !== undefined) contact.ward = asCleanString(ward).slice(0, 120);
    if (locality !== undefined) contact.locality = asCleanString(locality).slice(0, 150);
    if (administrativeArea !== undefined && asCleanString(administrativeArea)) {
      contact.administrativeArea = asCleanString(administrativeArea).slice(0, 150);
    }
    if (latitude !== undefined || longitude !== undefined) {
      const pLat = latitude !== "" && latitude !== null ? Number(latitude) : null;
      const pLng = longitude !== "" && longitude !== null ? Number(longitude) : null;
      contact.coordinates = {
        latitude: Number.isFinite(pLat) ? pLat : null,
        longitude: Number.isFinite(pLng) ? pLng : null,
      };
    }
    if (typeof isActive === "boolean") contact.isActive = isActive;
    if (verificationStatus && ["verified", "pending", "unverified"].includes(verificationStatus)) {
      contact.verificationStatus = verificationStatus;
      if (verificationStatus === "verified") {
        contact.verifiedBy = req.user._id;
        contact.verifiedAt = new Date();
      } else {
        contact.verifiedBy = null;
        contact.verifiedAt = null;
      }
    }

    await contact.save();
    return res.status(200).json({
      success: true,
      message: "Authority contact updated.",
      contact,
    });
  } catch (error) {
    console.error("Update authority contact error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update authority contact.",
    });
  }
};

const toggleAdminAuthorityContactStatus = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid contact ID." });
    }
    const contact = await AuthorityContact.findById(req.params.id);
    if (!contact) {
      return res.status(404).json({ success: false, message: "Authority contact not found." });
    }
    contact.isActive = !contact.isActive;
    await contact.save();
    return res.status(200).json({
      success: true,
      message: `Authority contact ${contact.isActive ? "activated" : "deactivated"}.`,
      contact,
    });
  } catch (error) {
    console.error("Toggle authority contact error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to toggle authority contact status.",
    });
  }
};

// ============================================================================
// CITIZEN REWARD VOUCHER APPROVAL
// ============================================================================

const listAdminVouchers = async (req, res) => {
  try {
    const vouchers = await Voucher.find({})
      .populate("citizen", "name email rewardPoints")
      .populate("reviewedBy", "name role")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return res.status(200).json({ success: true, vouchers });
  } catch (error) {
    console.error("List admin vouchers error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load reward voucher requests.",
    });
  }
};

const reviewAdminVoucher = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid voucher ID." });
    }
    const { decision, adminNote } = req.body || {};
    const result = await adminReviewVoucher({
      voucherId: req.params.id,
      adminId: req.user._id,
      decision,
      adminNote,
    });
    if (!result.ok) {
      return res.status(result.status).json({
        success: false,
        message: result.message,
      });
    }
    return res.status(200).json({
      success: true,
      message: result.message,
      voucher: result.voucher,
    });
  } catch (error) {
    console.error("Review admin voucher error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to review voucher request.",
    });
  }
};

module.exports = {
  getAdminOverview,
  listAdminComplaints,
  getAdminComplaintDetail,
  verifyAdminComplaint,
  rejectAdminComplaint,
  assignAdminComplaint,
  updateAdminComplaintPriority,
  escalateAdminComplaint,
  recommendAdminComplaintRouting,
  listAdminAuthorities,
  listSupervisors,
  getAdminAuthorityDetail,
  updateAdminAuthority,
  toggleAdminAuthorityStatus,
  listAdminDepartments,
  createAdminDepartment,
  updateAdminDepartment,
  toggleAdminDepartmentStatus,
  listAdminAuthorityContacts,
  createAdminAuthorityContact,
  updateAdminAuthorityContact,
  toggleAdminAuthorityContactStatus,
  listAdminVouchers,
  reviewAdminVoucher,
};
