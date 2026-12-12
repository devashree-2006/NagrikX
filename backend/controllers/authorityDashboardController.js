const Complaint = require("../models/Complaint");
const User = require("../models/User");
const { normalizeRole } = require("../middleware/roleMiddleware");
const {
  buildComplaintScopeQuery,
  buildOfficerScopeQuery,
  buildContainsInsensitiveRegex,
  buildExactInsensitiveRegex,
} = require("../utils/jurisdiction");
const {
  createAndDispatchNotification,
  notifyUsers,
  findJurisdictionSeniorOfficers,
  findDistrictAuthorities,
  findActiveAdmins,
} = require("../utils/notificationService");
const { sendCsvDownload } = require("../utils/csvHelper");
const { awardPointForResolvedComplaint } = require("../utils/rewardService");
const {
  isValidObjectId,
  asCleanString,
  parsePagination,
} = require("../utils/requestSanitizers");

const RESOLVED_STATUSES = ["Verified Resolved", "Resolved"];
const CLOSED_STATUSES = ["Verified Resolved", "Resolved", "Rejected"];
const PRIORITIES = ["Low", "Medium", "High", "Critical"];

const combineFilters = (...parts) => {
  const valid = parts.filter(
    (part) => part && typeof part === "object" && Object.keys(part).length > 0
  );
  if (valid.length === 0) return {};
  if (valid.length === 1) return valid[0];
  return { $and: valid };
};

const buildFilterCriteria = (query) => {
  const conditions = [];

  const searchParam = asCleanString(query.search);
  if (searchParam) {
    const regex = buildContainsInsensitiveRegex(searchParam);
    conditions.push({
      $or: [
        { complaintId: regex },
        { title: regex },
        { "location.address": regex },
        { assignedDepartment: regex },
      ],
    });
  }

  const statusParam = asCleanString(query.status);
  if (statusParam && statusParam !== "All") {
    if (statusParam === "Resolved") {
      conditions.push({ status: { $in: RESOLVED_STATUSES } });
    } else {
      conditions.push({ status: statusParam });
    }
  }

  const priorityParam = asCleanString(query.priority);
  if (priorityParam && PRIORITIES.includes(priorityParam)) {
    conditions.push({ priority: priorityParam });
  }

  const categoryParam = asCleanString(query.category);
  if (categoryParam && categoryParam !== "All") {
    conditions.push({ category: categoryParam });
  }

  const departmentParam = asCleanString(query.department);
  if (departmentParam && departmentParam !== "All") {
    conditions.push({
      assignedDepartment: buildExactInsensitiveRegex(departmentParam),
    });
  }

  const officerParam = asCleanString(query.assignedOfficer);
  if (officerParam && isValidObjectId(officerParam)) {
    conditions.push({ assignedOfficer: officerParam });
  }

  if (query.escalatedOnly === "true") {
    conditions.push({ status: "Escalated" });
  }

  if (query.overdue === "true") {
    conditions.push({
      dueDate: { $ne: null, $lt: new Date() },
      status: { $nin: CLOSED_STATUSES },
    });
  }

  return conditions.length > 0 ? { $and: conditions } : {};
};

const populateComplaint = (query) =>
  query
    .populate("citizen", "name email phone")
    .populate(
      "assignedOfficer",
      "name email phone role department administrativeArea"
    )
    .populate("reviewedBy", "name role")
    .populate("escalatedBy", "name role")
    .populate("inspectionNotes.addedBy", "name role")
    .populate("infoRequests.requestedBy", "name role")
    .populate("timeline.performedBy", "name role");

const findScopedComplaint = async (user, complaintId) => {
  if (!isValidObjectId(complaintId)) {
    return { errorStatus: 400, errorMessage: "Invalid complaint ID." };
  }

  const scope = await buildComplaintScopeQuery(user);
  const filter = combineFilters({ _id: complaintId }, scope);
  const complaint = await populateComplaint(Complaint.findOne(filter));

  if (!complaint) {
    return {
      errorStatus: 404,
      errorMessage: "Complaint not found within your permitted jurisdiction.",
    };
  }

  return { complaint };
};

const buildOfficerStatsMap = async (officerIds) => {
  if (!officerIds || officerIds.length === 0) {
    return new Map();
  }

  const now = new Date();
  const rows = await Complaint.aggregate([
    { $match: { assignedOfficer: { $in: officerIds } } },
    {
      $group: {
        _id: "$assignedOfficer",
        totalAssigned: { $sum: 1 },
        pendingAcceptance: {
          $sum: { $cond: [{ $eq: ["$status", "Assigned"] }, 1, 0] },
        },
        inProgress: {
          $sum: {
            $cond: [{ $in: ["$status", ["In Progress", "Reopened"]] }, 1, 0],
          },
        },
        awaitingReview: {
          $sum: {
            $cond: [{ $eq: ["$status", "Resolution Submitted"] }, 1, 0],
          },
        },
        resolved: {
          $sum: { $cond: [{ $in: ["$status", RESOLVED_STATUSES] }, 1, 0] },
        },
        escalated: {
          $sum: { $cond: [{ $eq: ["$status", "Escalated"] }, 1, 0] },
        },
        overdue: {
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

const sendCsvResponse = (res, filename, headers, rows) =>
  sendCsvDownload(res, filename, headers, rows);

// ============================================================================
// FIELD OFFICER ENDPOINTS
// ============================================================================

const getFieldOverview = async (req, res) => {
  try {
    const scope = { assignedOfficer: req.user._id };
    const now = new Date();

    const [
      totalAssigned,
      pendingAcceptance,
      inProgress,
      resolutionSubmitted,
      resolved,
      escalated,
      overdue,
      recentAssignments,
      supervisor,
    ] = await Promise.all([
      Complaint.countDocuments(scope),
      Complaint.countDocuments({ ...scope, status: "Assigned" }),
      Complaint.countDocuments({
        ...scope,
        status: { $in: ["In Progress", "Reopened"] },
      }),
      Complaint.countDocuments({ ...scope, status: "Resolution Submitted" }),
      Complaint.countDocuments({
        ...scope,
        status: { $in: RESOLVED_STATUSES },
      }),
      Complaint.countDocuments({ ...scope, status: "Escalated" }),
      Complaint.countDocuments({
        ...scope,
        dueDate: { $ne: null, $lt: now },
        status: { $nin: CLOSED_STATUSES },
      }),
      populateComplaint(
        Complaint.find({ ...scope, status: { $nin: CLOSED_STATUSES } })
          .sort({ priority: -1, updatedAt: -1 })
          .limit(6)
      ),
      req.user.reportsTo
        ? User.findById(req.user.reportsTo).select(
            "name email role department administrativeArea"
          )
        : Promise.resolve(null),
    ]);

    return res.status(200).json({
      success: true,
      stats: {
        totalAssigned,
        pendingAcceptance,
        inProgress,
        resolutionSubmitted,
        resolved,
        escalated,
        overdue,
      },
      supervisor,
      recentAssignments,
    });
  } catch (error) {
    console.error("Field overview error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load Field Officer overview.",
    });
  }
};

const getFieldComplaints = async (req, res) => {
  try {
    const scope = { assignedOfficer: req.user._id };
    const criteria = buildFilterCriteria(req.query);
    const filter = combineFilters(scope, criteria);
    const { page, limit, skip } = parsePagination(req.query);

    const [complaints, total] = await Promise.all([
      populateComplaint(
        Complaint.find(filter)
          .sort({ updatedAt: -1 })
          .skip(skip)
          .limit(limit)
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
    console.error("Field complaints list error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load assigned complaints.",
    });
  }
};

const getFieldComplaintDetail = async (req, res) => {
  try {
    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    return res.status(200).json({
      success: true,
      complaint: result.complaint,
    });
  } catch (error) {
    console.error("Field complaint detail error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to fetch complaint details.",
    });
  }
};

const acceptFieldComplaint = async (req, res) => {
  try {
    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    const complaint = result.complaint;
    if (!["Assigned", "Reopened"].includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot accept a complaint in "${complaint.status}" status.`,
      });
    }

    complaint.status = "In Progress";
    complaint.timeline.push({
      action: "Assignment Accepted",
      description: `Field Officer ${req.user.name} accepted the assignment and began field work.`,
      performedBy: req.user._id,
      performedByRole: normalizeRole(req.user.role),
    });

    await complaint.save();
    await createAndDispatchNotification({
      recipientId: complaint.citizen?._id || complaint.citizen,
      complaint,
      title: `Work Started: ${complaint.complaintId}`,
      message: `An assigned Field Officer has accepted "${complaint.title}" and started work.`,
      notificationType: "status_updated",
      deduplicationKey: `accepted:${complaint._id}:${complaint.timeline.length}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailStatusUpdates",
      emailConfig: {
        subject: `[NagrikX] Work In Progress — ${complaint.complaintId}`,
        heading: "Field Work Started",
        summary: `Your complaint ${complaint.complaintId} ("${complaint.title}") has been accepted by the assigned Field Officer and is now In Progress.`,
      },
    });
    const updated = await populateComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: "Assignment accepted and marked In Progress.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Accept field complaint error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to accept assignment.",
    });
  }
};

const addFieldProgress = async (req, res) => {
  try {
    const { note } = req.body || {};

    if (typeof note !== "string" || !note.trim()) {
      return res.status(400).json({
        success: false,
        message: "Inspection note is required.",
      });
    }

    if (note.trim().length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Inspection note cannot exceed 2000 characters.",
      });
    }

    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    const complaint = result.complaint;
    if (CLOSED_STATUSES.includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot add inspection progress to a closed complaint.",
      });
    }

    if (complaint.status === "Assigned" || complaint.status === "Reopened") {
      complaint.status = "In Progress";
    }

    const cleanNote = note.trim();
    complaint.inspectionNotes.push({
      note: cleanNote,
      addedBy: req.user._id,
      addedByRole: normalizeRole(req.user.role),
    });

    complaint.timeline.push({
      action: "Field Inspection Update",
      description: "Assigned field officer recorded a field inspection update.",
      performedBy: req.user._id,
      performedByRole: normalizeRole(req.user.role),
    });

    await complaint.save();
    await createAndDispatchNotification({
      recipientId: complaint.citizen?._id || complaint.citizen,
      complaint,
      title: `Inspection Update: ${complaint.complaintId}`,
      message: `A field inspection progress update was recorded for "${complaint.title}".`,
      notificationType: "status_updated",
      deduplicationKey: `progress:${complaint._id}:${complaint.inspectionNotes.length}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailStatusUpdates",
      emailConfig: {
        subject: `[NagrikX] Progress Update — ${complaint.complaintId}`,
        heading: "Inspection Progress Update",
        summary: `An assigned officer recorded a progress update for your complaint ${complaint.complaintId} ("${complaint.title}"). Log in to NagrikX to view the latest timeline.`,
      },
    });
    const updated = await populateComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: "Inspection note recorded.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Add field progress error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to record inspection note.",
    });
  }
};

const requestAdditionalInfo = async (req, res) => {
  try {
    const { message } = req.body || {};

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please specify what additional information is required.",
      });
    }

    if (message.trim().length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Request message cannot exceed 1000 characters.",
      });
    }

    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    const complaint = result.complaint;
    if (CLOSED_STATUSES.includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot request additional information on a closed complaint.",
      });
    }

    const cleanMessage = message.trim();
    complaint.infoRequests.push({
      message: cleanMessage,
      requestedBy: req.user._id,
    });

    complaint.timeline.push({
      action: "Additional Information Requested",
      description: cleanMessage,
      performedBy: req.user._id,
      performedByRole: normalizeRole(req.user.role),
    });

    await complaint.save();
    await createAndDispatchNotification({
      recipientId: complaint.citizen?._id || complaint.citizen,
      complaint,
      title: `Information Requested: ${complaint.complaintId}`,
      message: `The assigned officer requested additional information: ${cleanMessage}`,
      notificationType: "info_requested",
      deduplicationKey: `info_req:${complaint._id}:${complaint.infoRequests.length}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailInfoRequests",
      emailConfig: {
        subject: `[NagrikX] Additional Information Needed — ${complaint.complaintId}`,
        heading: "Additional Information Requested",
        summary: `The assigned officer requested more details regarding your complaint ${complaint.complaintId}: "${cleanMessage}". Please sign in to reply.`,
      },
    });
    const updated = await populateComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: "Information request logged on the complaint.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Request info error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to submit information request.",
    });
  }
};

const submitFieldResolution = async (req, res) => {
  try {
    const { message } = req.body || {};

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        success: false,
        message: "Resolution summary is required.",
      });
    }

    if (message.trim().length > 2500) {
      return res.status(400).json({
        success: false,
        message: "Resolution summary cannot exceed 2500 characters.",
      });
    }

    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    const complaint = result.complaint;
    if (
      !["Assigned", "In Progress", "Reopened", "Escalated"].includes(
        complaint.status
      )
    ) {
      return res.status(400).json({
        success: false,
        message: `Cannot submit resolution when complaint status is "${complaint.status}".`,
      });
    }

    const cleanMessage = message.trim();
    complaint.status = "Resolution Submitted";
    complaint.authorityResolution = {
      message: cleanMessage,
      evidence: complaint.authorityResolution?.evidence || [],
      submittedAt: new Date(),
      submittedBy: req.user._id,
    };

    complaint.timeline.push({
      action: "Resolution Submitted",
      description: cleanMessage,
      performedBy: req.user._id,
      performedByRole: normalizeRole(req.user.role),
    });

    await complaint.save();
    await createAndDispatchNotification({
      recipientId: complaint.citizen?._id || complaint.citizen,
      complaint,
      title: `Resolution Submitted: ${complaint.complaintId}`,
      message: `Field resolution has been submitted for "${complaint.title}" and is awaiting supervisory verification.`,
      notificationType: "resolution_submitted",
      deduplicationKey: `res_sub_cit:${complaint._id}:${complaint.timeline.length}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailStatusUpdates",
      emailConfig: {
        subject: `[NagrikX] Resolution Submitted — ${complaint.complaintId}`,
        heading: "Resolution Submitted for Verification",
        summary: `A field resolution report has been submitted for your complaint ${complaint.complaintId}. It is now awaiting supervisory verification.`,
      },
    });
    const seniorReviewers = await findJurisdictionSeniorOfficers(complaint);
    await notifyUsers(seniorReviewers, () => ({
      complaint,
      title: `Resolution Awaiting Review: ${complaint.complaintId}`,
      message: `${req.user.name} submitted resolution details for "${complaint.title}".`,
      notificationType: "resolution_submitted",
      deduplicationKey: `res_sub_snr:${complaint._id}:${complaint.timeline.length}`,
      actionRoute: "Resolution Reviews",
      preferenceKey: "emailStatusUpdates",
      emailConfig: {
        subject: `[NagrikX] Resolution Review Needed — ${complaint.complaintId}`,
        heading: "Field Resolution Ready for Review",
        summary: `Field Officer ${req.user.name} submitted a resolution for ${complaint.complaintId}. Please review and approve or return it.`,
      },
    }));
    const updated = await populateComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: "Resolution submitted for Senior Officer review.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Submit field resolution error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to submit resolution details.",
    });
  }
};

const escalateFieldComplaint = async (req, res) => {
  try {
    const { reason } = req.body || {};

    if (typeof reason !== "string" || !reason.trim()) {
      return res.status(400).json({
        success: false,
        message: "Escalation reason is required.",
      });
    }

    if (reason.trim().length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Escalation reason cannot exceed 1000 characters.",
      });
    }

    if (reason.trim().length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Escalation reason cannot exceed 1000 characters.",
      });
    }

    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    const complaint = result.complaint;
    if (CLOSED_STATUSES.includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot escalate a closed complaint.",
      });
    }

    const cleanReason = reason.trim();
    complaint.status = "Escalated";
    complaint.escalationLevel = (complaint.escalationLevel || 0) + 1;
    complaint.escalatedBy = req.user._id;
    complaint.escalatedAt = new Date();
    complaint.escalationReason = cleanReason;

    complaint.timeline.push({
      action: "Escalated by Field Officer",
      description: cleanReason,
      performedBy: req.user._id,
      performedByRole: normalizeRole(req.user.role),
    });

    await complaint.save();
    const seniorTargets = await findJurisdictionSeniorOfficers(complaint);
    await notifyUsers(seniorTargets, () => ({
      complaint,
      title: `Escalated by Field Officer: ${complaint.complaintId}`,
      message: `${req.user.name} escalated "${complaint.title}": ${cleanReason}`,
      notificationType: "complaint_escalated",
      deduplicationKey: `fld_esc_snr:${complaint._id}:L${complaint.escalationLevel}`,
      actionRoute: "Jurisdiction Queue",
      preferenceKey: "emailEscalations",
      emailConfig: {
        subject: `[NagrikX] Escalated Complaint — ${complaint.complaintId}`,
        heading: "Complaint Escalated by Field Officer",
        summary: `Complaint ${complaint.complaintId} was escalated by Field Officer ${req.user.name}: ${cleanReason}`,
      },
    }));
    await createAndDispatchNotification({
      recipientId: complaint.citizen?._id || complaint.citizen,
      complaint,
      title: `Complaint Escalated: ${complaint.complaintId}`,
      message: `Your complaint "${complaint.title}" has been escalated to supervising authorities.`,
      notificationType: "complaint_escalated",
      deduplicationKey: `fld_esc_cit:${complaint._id}:L${complaint.escalationLevel}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailEscalations",
      emailConfig: {
        subject: `[NagrikX] Complaint Escalated — ${complaint.complaintId}`,
        heading: "Complaint Escalated to Supervising Authorities",
        summary: `Your complaint ${complaint.complaintId} ("${complaint.title}") has been escalated to supervising authorities for priority attention.`,
      },
    });
    const updated = await populateComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: "Complaint escalated to supervising authorities.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Escalate field complaint error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to escalate complaint.",
    });
  }
};

// ============================================================================
// SENIOR OFFICER ENDPOINTS
// ============================================================================

const getSeniorOverview = async (req, res) => {
  try {
    const scope = await buildComplaintScopeQuery(req.user);
    const officerScope = buildOfficerScopeQuery(req.user);
    const now = new Date();

    const [
      totalComplaints,
      unassignedCount,
      inProgressCount,
      awaitingReviewCount,
      resolvedCount,
      escalatedCount,
      overdueCount,
      fieldOfficerCount,
      reviewQueue,
      overdueQueue,
    ] = await Promise.all([
      Complaint.countDocuments(scope),
      Complaint.countDocuments(
        combineFilters(scope, {
          assignedOfficer: null,
          status: { $nin: CLOSED_STATUSES },
        })
      ),
      Complaint.countDocuments(
        combineFilters(scope, {
          status: { $in: ["Assigned", "In Progress", "Reopened"] },
        })
      ),
      Complaint.countDocuments(
        combineFilters(scope, { status: "Resolution Submitted" })
      ),
      Complaint.countDocuments(
        combineFilters(scope, { status: { $in: RESOLVED_STATUSES } })
      ),
      Complaint.countDocuments(combineFilters(scope, { status: "Escalated" })),
      Complaint.countDocuments(
        combineFilters(scope, {
          dueDate: { $ne: null, $lt: now },
          status: { $nin: CLOSED_STATUSES },
        })
      ),
      User.countDocuments({ ...officerScope, accountStatus: "active" }),
      populateComplaint(
        Complaint.find(combineFilters(scope, { status: "Resolution Submitted" }))
          .sort({ updatedAt: -1 })
          .limit(5)
      ),
      populateComplaint(
        Complaint.find(
          combineFilters(scope, {
            dueDate: { $ne: null, $lt: now },
            status: { $nin: CLOSED_STATUSES },
          })
        )
          .sort({ dueDate: 1 })
          .limit(5)
      ),
    ]);

    return res.status(200).json({
      success: true,
      stats: {
        totalComplaints,
        unassignedCount,
        inProgressCount,
        awaitingReviewCount,
        resolvedCount,
        escalatedCount,
        overdueCount,
        fieldOfficerCount,
      },
      reviewQueue,
      overdueQueue,
    });
  } catch (error) {
    console.error("Senior overview error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load Senior Officer overview.",
    });
  }
};

const getSeniorComplaints = async (req, res) => {
  try {
    const scope = await buildComplaintScopeQuery(req.user);
    const criteria = buildFilterCriteria(req.query);
    const filter = combineFilters(scope, criteria);
    const { page, limit, skip } = parsePagination(req.query);

    const [complaints, total] = await Promise.all([
      populateComplaint(
        Complaint.find(filter)
          .sort({ updatedAt: -1 })
          .skip(skip)
          .limit(limit)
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
    console.error("Senior complaints error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load jurisdiction complaints.",
    });
  }
};

const getSeniorComplaintDetail = async (req, res) => {
  try {
    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    return res.status(200).json({
      success: true,
      complaint: result.complaint,
    });
  } catch (error) {
    console.error("Senior complaint detail error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to fetch complaint details.",
    });
  }
};

const getSeniorOfficers = async (req, res) => {
  try {
    const officerScope = buildOfficerScopeQuery(req.user);
    const officers = await User.find(officerScope)
      .select("-password")
      .sort({ name: 1 })
      .lean();

    const statsMap = await buildOfficerStatsMap(officers.map((o) => o._id));

    const enriched = officers.map((officer) => {
      const s = statsMap.get(String(officer._id)) || {};
      return {
        ...officer,
        id: officer._id,
        metrics: {
          totalAssigned: s.totalAssigned || 0,
          pendingAcceptance: s.pendingAcceptance || 0,
          inProgress: s.inProgress || 0,
          awaitingReview: s.awaitingReview || 0,
          resolved: s.resolved || 0,
          escalated: s.escalated || 0,
          overdue: s.overdue || 0,
        },
      };
    });

    return res.status(200).json({
      success: true,
      officers: enriched,
    });
  } catch (error) {
    console.error("Senior officers error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load Field Officers in your jurisdiction.",
    });
  }
};

const assignSeniorComplaint = async (req, res) => {
  try {
    const { officerId, priority, dueDate } = req.body || {};

    if (!isValidObjectId(officerId)) {
      return res.status(400).json({
        success: false,
        message: "Please select a valid Field Officer.",
      });
    }

    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    const complaint = result.complaint;
    if (CLOSED_STATUSES.includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot assign a closed or rejected complaint.",
      });
    }

    const officerScope = buildOfficerScopeQuery(req.user);
    const targetOfficer = await User.findOne(
      combineFilters(officerScope, {
        _id: officerId,
        accountStatus: "active",
      })
    );

    if (!targetOfficer) {
      return res.status(403).json({
        success: false,
        message:
          "Selected officer is not an active Field Officer within your jurisdiction.",
      });
    }

    if (priority && !PRIORITIES.includes(priority)) {
      return res.status(400).json({
        success: false,
        message: "Invalid priority value.",
      });
    }

    if (dueDate) {
      const parsedDate = new Date(dueDate);
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: "Invalid due date.",
        });
      }
      complaint.dueDate = parsedDate;
    }

    const previousOfficerId = complaint.assignedOfficer?._id
      ? String(complaint.assignedOfficer._id)
      : null;

    complaint.assignedOfficer = targetOfficer._id;
    if (
      (!complaint.assignedDepartment ||
        complaint.assignedDepartment === "Unassigned") &&
      targetOfficer.department
    ) {
      complaint.assignedDepartment = targetOfficer.department;
    }
    if (!complaint.administrativeArea && targetOfficer.administrativeArea) {
      complaint.administrativeArea = targetOfficer.administrativeArea;
    }
    if (priority) {
      complaint.priority = priority;
    }
    complaint.status = "Assigned";

    complaint.timeline.push({
      action: previousOfficerId
        ? "Complaint Reassigned"
        : "Complaint Assigned",
      description: `Assigned to Field Officer ${targetOfficer.name} (${targetOfficer.department || "Field Operations"}).`,
      performedBy: req.user._id,
      performedByRole: "senior_officer",
    });

    await complaint.save();
    await createAndDispatchNotification({
      recipientUser: targetOfficer,
      complaint,
      title: `${previousOfficerId ? "Complaint Reassigned" : "New Assignment"}: ${complaint.complaintId}`,
      message: `You have been assigned "${complaint.title}" (${complaint.location?.address || "Zone"}).`,
      notificationType: previousOfficerId ? "complaint_reassigned" : "complaint_assigned",
      deduplicationKey: `snr_assign_off:${complaint._id}:${targetOfficer._id}:${complaint.timeline.length}`,
      actionRoute: "My Assignments",
      preferenceKey: "emailAssignments",
      emailConfig: {
        subject: `[NagrikX] Complaint Assigned — ${complaint.complaintId}`,
        heading: previousOfficerId ? "Complaint Reassigned to You" : "New Complaint Assigned",
        summary: `Senior Officer ${req.user.name} assigned complaint ${complaint.complaintId} ("${complaint.title}") to you.`,
      },
    });
    await createAndDispatchNotification({
      recipientId: complaint.citizen?._id || complaint.citizen,
      complaint,
      title: `Authority Assigned: ${complaint.complaintId}`,
      message: `Your complaint "${complaint.title}" has been assigned to a Field Officer in ${complaint.assignedDepartment}.`,
      notificationType: "complaint_assigned",
      deduplicationKey: `snr_assign_cit:${complaint._id}:${complaint.timeline.length}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailAssignments",
      emailConfig: {
        subject: `[NagrikX] Officer Assigned — ${complaint.complaintId}`,
        heading: "Officer Assigned to Your Complaint",
        summary: `Your complaint ${complaint.complaintId} has been assigned to a Field Officer in ${complaint.assignedDepartment}.`,
      },
    });
    const updated = await populateComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: `Complaint assigned to ${targetOfficer.name}.`,
      complaint: updated,
    });
  } catch (error) {
    console.error("Senior assign error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to assign complaint.",
    });
  }
};

const reviewSeniorResolution = async (req, res) => {
  try {
    const { decision, remarks } = req.body || {};

    if (!["approve", "return"].includes(decision)) {
      return res.status(400).json({
        success: false,
        message: "Review decision must be 'approve' or 'return'.",
      });
    }

    const cleanRemarks = typeof remarks === "string" ? remarks.trim() : "";

    if (cleanRemarks.length > 1500) {
      return res.status(400).json({
        success: false,
        message: "Review remarks cannot exceed 1500 characters.",
      });
    }

    if (decision === "return" && !cleanRemarks) {
      return res.status(400).json({
        success: false,
        message: "Remarks are required when returning incomplete work.",
      });
    }

    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    const complaint = result.complaint;
    if (complaint.status !== "Resolution Submitted") {
      return res.status(400).json({
        success: false,
        message: "Only complaints with submitted resolutions can be reviewed.",
      });
    }

    complaint.reviewedBy = req.user._id;
    complaint.reviewedAt = new Date();
    complaint.reviewRemarks = cleanRemarks;

    if (decision === "approve") {
      complaint.status = "Verified Resolved";
      complaint.timeline.push({
        action: "Resolution Approved",
        description:
          cleanRemarks ||
          `Resolution verified and approved by Senior Officer ${req.user.name}.`,
        performedBy: req.user._id,
        performedByRole: "senior_officer",
      });
    } else {
      complaint.status = "Reopened";
      complaint.timeline.push({
        action: "Resolution Returned for Rework",
        description: cleanRemarks,
        performedBy: req.user._id,
        performedByRole: "senior_officer",
      });
    }

    await complaint.save();
    if (decision === "approve") {
      await awardPointForResolvedComplaint(complaint);
      await createAndDispatchNotification({
        recipientId: complaint.citizen?._id || complaint.citizen,
        complaint,
        title: `Complaint Resolved: ${complaint.complaintId}`,
        message: `Your complaint "${complaint.title}" has been verified and marked Resolved. Please share your feedback.`,
        notificationType: "complaint_resolved",
        deduplicationKey: `resolved_cit:${complaint._id}:${complaint.timeline.length}`,
        actionRoute: "My Complaints",
        preferenceKey: "emailStatusUpdates",
        emailConfig: {
          subject: `[NagrikX] Complaint Resolved — ${complaint.complaintId}`,
          heading: "Your Complaint Has Been Resolved",
          summary: `Your complaint ${complaint.complaintId} ("${complaint.title}") has been verified and marked Resolved. Sign in to view resolution details and submit feedback.`,
        },
      });
      if (complaint.assignedOfficer) {
        await createAndDispatchNotification({
          recipientId: complaint.assignedOfficer?._id || complaint.assignedOfficer,
          complaint,
          title: `Resolution Approved: ${complaint.complaintId}`,
          message: `Senior Officer ${req.user.name} approved your resolution for "${complaint.title}".`,
          notificationType: "resolution_approved",
          deduplicationKey: `resolved_off:${complaint._id}:${complaint.timeline.length}`,
          actionRoute: "Completed Work",
        });
      }
    } else {
      if (complaint.assignedOfficer) {
        await createAndDispatchNotification({
          recipientId: complaint.assignedOfficer?._id || complaint.assignedOfficer,
          complaint,
          title: `Resolution Returned for Rework: ${complaint.complaintId}`,
          message: `Senior Officer ${req.user.name} returned "${complaint.title}": ${cleanRemarks}`,
          notificationType: "resolution_returned",
          deduplicationKey: `returned_off:${complaint._id}:${complaint.timeline.length}`,
          actionRoute: "Field Workspace",
          preferenceKey: "emailStatusUpdates",
          emailConfig: {
            subject: `[NagrikX] Rework Requested — ${complaint.complaintId}`,
            heading: "Resolution Returned for Rework",
            summary: `Senior Officer ${req.user.name} returned complaint ${complaint.complaintId} for additional work: ${cleanRemarks}`,
          },
        });
      }
      await createAndDispatchNotification({
        recipientId: complaint.citizen?._id || complaint.citizen,
        complaint,
        title: `Further Action Ordered: ${complaint.complaintId}`,
        message: `Supervising review returned "${complaint.title}" for additional field action.`,
        notificationType: "status_updated",
        deduplicationKey: `returned_cit:${complaint._id}:${complaint.timeline.length}`,
        actionRoute: "My Complaints",
      });
    }
    const updated = await populateComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message:
        decision === "approve"
          ? "Resolution approved and complaint marked Verified Resolved."
          : "Complaint returned to Field Officer for further action.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Review resolution error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to complete resolution review.",
    });
  }
};

const escalateSeniorComplaint = async (req, res) => {
  try {
    const { reason } = req.body || {};

    if (typeof reason !== "string" || !reason.trim()) {
      return res.status(400).json({
        success: false,
        message: "Escalation reason is required.",
      });
    }

    if (reason.trim().length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Escalation reason cannot exceed 1000 characters.",
      });
    }

    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    const complaint = result.complaint;
    if (CLOSED_STATUSES.includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot escalate a closed complaint.",
      });
    }

    const cleanReason = reason.trim();
    complaint.status = "Escalated";
    complaint.escalationLevel = Math.max(
      2,
      (complaint.escalationLevel || 0) + 1
    );
    complaint.escalatedBy = req.user._id;
    complaint.escalatedAt = new Date();
    complaint.escalationReason = cleanReason;

    complaint.timeline.push({
      action: "Escalated to District Authority",
      description: cleanReason,
      performedBy: req.user._id,
      performedByRole: "senior_officer",
    });

    await complaint.save();
    const districtTargets = await findDistrictAuthorities(complaint);
    await notifyUsers(districtTargets, () => ({
      complaint,
      title: `Escalated to District: ${complaint.complaintId}`,
      message: `Senior Officer ${req.user.name} escalated "${complaint.title}": ${cleanReason}`,
      notificationType: "complaint_escalated",
      deduplicationKey: `snr_esc_dst:${complaint._id}:L${complaint.escalationLevel}`,
      actionRoute: "Escalations & High Priority",
      preferenceKey: "emailEscalations",
      emailConfig: {
        subject: `[NagrikX] District Escalation — ${complaint.complaintId}`,
        heading: "Complaint Escalated to District Authority",
        summary: `Senior Officer ${req.user.name} escalated ${complaint.complaintId} to District Authority: ${cleanReason}`,
      },
    }));
    await createAndDispatchNotification({
      recipientId: complaint.citizen?._id || complaint.citizen,
      complaint,
      title: `Complaint Escalated: ${complaint.complaintId}`,
      message: `Your complaint "${complaint.title}" has been escalated to the District Authority.`,
      notificationType: "complaint_escalated",
      deduplicationKey: `snr_esc_cit:${complaint._id}:L${complaint.escalationLevel}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailEscalations",
      emailConfig: {
        subject: `[NagrikX] District Escalation — ${complaint.complaintId}`,
        heading: "Complaint Escalated to District Authority",
        summary: `Your complaint ${complaint.complaintId} ("${complaint.title}") has been escalated to the District Authority for urgent oversight.`,
      },
    });
    const updated = await populateComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: "Complaint escalated to District Authority.",
      complaint: updated,
    });
  } catch (error) {
    console.error("Senior escalate error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to escalate complaint.",
    });
  }
};

const getSeniorReport = async (req, res) => {
  try {
    const scope = await buildComplaintScopeQuery(req.user);
    const officerScope = buildOfficerScopeQuery(req.user);

    const [byStatus, byCategory, officers, complaints] = await Promise.all([
      Complaint.aggregate([
        { $match: scope },
        { $group: { _id: "$status", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Complaint.aggregate([
        { $match: scope },
        { $group: { _id: "$category", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      User.find(officerScope).select("-password").lean(),
      req.query.format === "csv"
        ? Complaint.find(scope)
            .populate("assignedOfficer", "name email")
            .sort({ createdAt: -1 })
            .limit(5000)
            .lean()
        : Promise.resolve([]),
    ]);

    if (req.query.format === "csv") {
      return sendCsvResponse(
        res,
        "nagrikx-department-report.csv",
        [
          "Complaint ID",
          "Title",
          "Category",
          "Department",
          "Status",
          "Priority",
          "Location",
          "Assigned Officer",
          "Due Date",
          "Created At",
        ],
        complaints.map((c) => [
          c.complaintId,
          c.title,
          c.category,
          c.assignedDepartment,
          c.status,
          c.priority || "Medium",
          c.location?.address || "",
          c.assignedOfficer?.name || "Unassigned",
          c.dueDate ? new Date(c.dueDate).toISOString() : "",
          c.createdAt ? new Date(c.createdAt).toISOString() : "",
        ])
      );
    }

    const statsMap = await buildOfficerStatsMap(officers.map((o) => o._id));
    const officerPerformance = officers.map((officer) => {
      const s = statsMap.get(String(officer._id)) || {};
      const totalAssigned = s.totalAssigned || 0;
      const resolved = s.resolved || 0;
      return {
        id: officer._id,
        name: officer.name,
        email: officer.email,
        accountStatus: officer.accountStatus,
        totalAssigned,
        inProgress: s.inProgress || 0,
        awaitingReview: s.awaitingReview || 0,
        resolved,
        overdue: s.overdue || 0,
        resolutionRate:
          totalAssigned > 0 ? Math.round((resolved / totalAssigned) * 100) : 0,
      };
    });

    const total = byStatus.reduce((acc, row) => acc + row.count, 0);
    const resolvedTotal = byStatus
      .filter((row) => RESOLVED_STATUSES.includes(row._id))
      .reduce((acc, row) => acc + row.count, 0);

    return res.status(200).json({
      success: true,
      summary: {
        total,
        resolvedTotal,
        resolutionRate: total > 0 ? Math.round((resolvedTotal / total) * 100) : 0,
      },
      byStatus,
      byCategory,
      officerPerformance,
    });
  } catch (error) {
    console.error("Senior report error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to generate department report.",
    });
  }
};

// ============================================================================
// DISTRICT AUTHORITY ENDPOINTS
// ============================================================================

const getDistrictOverview = async (req, res) => {
  try {
    const scope = await buildComplaintScopeQuery(req.user);
    const officerScope = buildOfficerScopeQuery(req.user);
    const now = new Date();

    const [
      totalComplaints,
      pendingCount,
      inProgressCount,
      escalatedCount,
      highPriorityCount,
      overdueCount,
      resolvedCount,
      officerCount,
      departmentBreakdown,
      hotspotAreas,
    ] = await Promise.all([
      Complaint.countDocuments(scope),
      Complaint.countDocuments(
        combineFilters(scope, {
          status: { $in: ["Submitted", "Under Review", "Under Verification", "Verified", "Assigned"] },
        })
      ),
      Complaint.countDocuments(
        combineFilters(scope, {
          status: { $in: ["In Progress", "Resolution Submitted", "Reopened"] },
        })
      ),
      Complaint.countDocuments(combineFilters(scope, { status: "Escalated" })),
      Complaint.countDocuments(
        combineFilters(scope, {
          priority: { $in: ["High", "Critical"] },
          status: { $nin: CLOSED_STATUSES },
        })
      ),
      Complaint.countDocuments(
        combineFilters(scope, {
          dueDate: { $ne: null, $lt: now },
          status: { $nin: CLOSED_STATUSES },
        })
      ),
      Complaint.countDocuments(
        combineFilters(scope, { status: { $in: RESOLVED_STATUSES } })
      ),
      User.countDocuments({ ...officerScope, accountStatus: "active" }),
      Complaint.aggregate([
        { $match: scope },
        {
          $group: {
            _id: "$assignedDepartment",
            total: { $sum: 1 },
            pending: {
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
            inProgress: {
              $sum: {
                $cond: [
                  {
                    $in: [
                      "$status",
                      ["In Progress", "Resolution Submitted", "Reopened"],
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            escalated: {
              $sum: { $cond: [{ $eq: ["$status", "Escalated"] }, 1, 0] },
            },
            resolved: {
              $sum: { $cond: [{ $in: ["$status", RESOLVED_STATUSES] }, 1, 0] },
            },
          },
        },
        { $sort: { total: -1 } },
      ]),
      Complaint.aggregate([
        { $match: scope },
        {
          $group: {
            _id: "$location.address",
            count: { $sum: 1 },
            escalated: {
              $sum: { $cond: [{ $eq: ["$status", "Escalated"] }, 1, 0] },
            },
            unresolved: {
              $sum: {
                $cond: [{ $not: { $in: ["$status", CLOSED_STATUSES] } }, 1, 0],
              },
            },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 6 },
      ]),
    ]);

    return res.status(200).json({
      success: true,
      stats: {
        totalComplaints,
        pendingCount,
        inProgressCount,
        escalatedCount,
        highPriorityCount,
        overdueCount,
        resolvedCount,
        officerCount,
      },
      departmentBreakdown,
      hotspotAreas,
    });
  } catch (error) {
    console.error("District overview error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load District Authority overview.",
    });
  }
};

const getDistrictComplaints = async (req, res) => {
  try {
    const scope = await buildComplaintScopeQuery(req.user);
    const criteria = buildFilterCriteria(req.query);
    const filter = combineFilters(scope, criteria);
    const { page, limit, skip } = parsePagination(req.query);

    const [complaints, total] = await Promise.all([
      populateComplaint(
        Complaint.find(filter)
          .sort({ updatedAt: -1 })
          .skip(skip)
          .limit(limit)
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
    console.error("District complaints error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load district complaints.",
    });
  }
};

const getDistrictComplaintDetail = async (req, res) => {
  try {
    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    return res.status(200).json({
      success: true,
      complaint: result.complaint,
    });
  } catch (error) {
    console.error("District complaint detail error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to fetch complaint details.",
    });
  }
};

const getDistrictOfficers = async (req, res) => {
  try {
    const officerScope = buildOfficerScopeQuery(req.user);
    const officers = await User.find(officerScope)
      .select("-password")
      .populate("reportsTo", "name role")
      .sort({ role: 1, name: 1 })
      .lean();

    const statsMap = await buildOfficerStatsMap(officers.map((o) => o._id));

    const enriched = officers.map((officer) => {
      const s = statsMap.get(String(officer._id)) || {};
      return {
        ...officer,
        id: officer._id,
        metrics: {
          totalAssigned: s.totalAssigned || 0,
          pendingAcceptance: s.pendingAcceptance || 0,
          inProgress: s.inProgress || 0,
          awaitingReview: s.awaitingReview || 0,
          resolved: s.resolved || 0,
          escalated: s.escalated || 0,
          overdue: s.overdue || 0,
        },
      };
    });

    return res.status(200).json({
      success: true,
      officers: enriched,
    });
  } catch (error) {
    console.error("District officers error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load officers in your district.",
    });
  }
};

const updateDistrictComplaintPriority = async (req, res) => {
  try {
    const { priority, dueDate } = req.body || {};

    if (!priority && !dueDate) {
      return res.status(400).json({
        success: false,
        message: "Provide a priority or due date to update.",
      });
    }

    if (priority && !PRIORITIES.includes(priority)) {
      return res.status(400).json({
        success: false,
        message: "Invalid priority value.",
      });
    }

    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    const complaint = result.complaint;
    if (CLOSED_STATUSES.includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot update priority on a closed complaint.",
      });
    }

    const changes = [];
    if (priority && priority !== complaint.priority) {
      changes.push(`priority set to ${priority}`);
      complaint.priority = priority;
    }

    if (dueDate) {
      const parsedDate = new Date(dueDate);
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({
          success: false,
          message: "Invalid due date.",
        });
      }
      complaint.dueDate = parsedDate;
      changes.push(`due date set to ${parsedDate.toISOString().slice(0, 10)}`);
    }

    if (changes.length > 0) {
      complaint.timeline.push({
        action: "District Priority Update",
        description: `District Authority updated ${changes.join(" and ")}.`,
        performedBy: req.user._id,
        performedByRole: "district_authority",
      });
    }

    await complaint.save();
    const updated = await populateComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: "Complaint priority/deadline updated.",
      complaint: updated,
    });
  } catch (error) {
    console.error("District priority error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update priority.",
    });
  }
};

const reassignDistrictComplaint = async (req, res) => {
  try {
    const { officerId, remarks } = req.body || {};

    if (!isValidObjectId(officerId)) {
      return res.status(400).json({
        success: false,
        message: "Please select a valid officer.",
      });
    }

    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    const complaint = result.complaint;
    if (CLOSED_STATUSES.includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot reassign a closed complaint.",
      });
    }

    const officerScope = buildOfficerScopeQuery(req.user);
    const targetOfficer = await User.findOne(
      combineFilters(officerScope, {
        _id: officerId,
        accountStatus: "active",
      })
    );

    if (!targetOfficer) {
      return res.status(403).json({
        success: false,
        message: "Selected officer is not active within your district.",
      });
    }

    complaint.assignedOfficer = targetOfficer._id;
    if (targetOfficer.department) {
      complaint.assignedDepartment = targetOfficer.department;
    }
    if (!complaint.administrativeArea && targetOfficer.administrativeArea) {
      complaint.administrativeArea = targetOfficer.administrativeArea;
    }
    complaint.status = "Assigned";

    const cleanRemarks = typeof remarks === "string" ? remarks.trim() : "";
    if (cleanRemarks.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Remarks cannot exceed 1000 characters.",
      });
    }
    complaint.timeline.push({
      action: "District Authority Assignment",
      description:
        cleanRemarks ||
        `District Authority assigned complaint to ${targetOfficer.name} (${targetOfficer.role.replace(/_/g, " ")}).`,
      performedBy: req.user._id,
      performedByRole: "district_authority",
    });

    await complaint.save();
    await createAndDispatchNotification({
      recipientUser: targetOfficer,
      complaint,
      title: `District Assignment: ${complaint.complaintId}`,
      message: `District Authority assigned "${complaint.title}" to you.`,
      notificationType: "complaint_assigned",
      deduplicationKey: `dst_assign_off:${complaint._id}:${targetOfficer._id}:${complaint.timeline.length}`,
      actionRoute: targetOfficer.role === "senior_officer" ? "Jurisdiction Queue" : "My Assignments",
      preferenceKey: "emailAssignments",
      emailConfig: {
        subject: `[NagrikX] District Authority Assignment — ${complaint.complaintId}`,
        heading: "District Assignment Received",
        summary: `District Authority ${req.user.name} assigned complaint ${complaint.complaintId} ("${complaint.title}") to you.`,
      },
    });
    await createAndDispatchNotification({
      recipientId: complaint.citizen?._id || complaint.citizen,
      complaint,
      title: `Complaint Reassigned: ${complaint.complaintId}`,
      message: `District Authority assigned "${complaint.title}" for priority handling.`,
      notificationType: "complaint_reassigned",
      deduplicationKey: `dst_assign_cit:${complaint._id}:${complaint.timeline.length}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailAssignments",
    });
    const updated = await populateComplaint(Complaint.findById(complaint._id));

    return res.status(200).json({
      success: true,
      message: `Complaint assigned to ${targetOfficer.name}.`,
      complaint: updated,
    });
  } catch (error) {
    console.error("District reassign error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to assign complaint.",
    });
  }
};

const districtComplaintAction = async (req, res) => {
  try {
    const { action, reason, remarks } = req.body || {};

    if (!["escalate_to_admin", "resolve"].includes(action)) {
      return res.status(400).json({
        success: false,
        message: "Action must be 'escalate_to_admin' or 'resolve'.",
      });
    }

    const result = await findScopedComplaint(req.user, req.params.id);
    if (result.errorStatus) {
      return res.status(result.errorStatus).json({
        success: false,
        message: result.errorMessage,
      });
    }

    const complaint = result.complaint;
    if (CLOSED_STATUSES.includes(complaint.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot perform this action on a closed complaint.",
      });
    }

    if (action === "escalate_to_admin") {
      const cleanReason = typeof reason === "string" ? reason.trim() : "";
      if (!cleanReason) {
        return res.status(400).json({
          success: false,
          message: "Please provide a reason to escalate to Platform Admin.",
        });
      }
      if (cleanReason.length > 1000) {
        return res.status(400).json({
          success: false,
          message: "Escalation reason cannot exceed 1000 characters.",
        });
      }

      complaint.status = "Escalated";
      complaint.escalationLevel = Math.max(
        3,
        (complaint.escalationLevel || 0) + 1
      );
      complaint.escalatedBy = req.user._id;
      complaint.escalatedAt = new Date();
      complaint.escalationReason = cleanReason;
      complaint.timeline.push({
        action: "Escalated to Platform Admin",
        description: cleanReason,
        performedBy: req.user._id,
        performedByRole: "district_authority",
      });

      await complaint.save();
      const admins = await findActiveAdmins();
      await notifyUsers(admins, () => ({
        complaint,
        title: `Serious Escalation to Admin: ${complaint.complaintId}`,
        message: `District Authority ${req.user.name} escalated "${complaint.title}" to Platform Admin: ${cleanReason}`,
        notificationType: "complaint_escalated",
        deduplicationKey: `dst_esc_adm:${complaint._id}:L${complaint.escalationLevel}`,
        actionRoute: "Complaint Management",
        preferenceKey: "emailEscalations",
        emailConfig: {
          subject: `[NagrikX] Urgent Admin Escalation — ${complaint.complaintId}`,
          heading: "Escalated from District Authority",
          summary: `District Authority ${req.user.name} escalated complaint ${complaint.complaintId} to Platform Admin: ${cleanReason}`,
        },
      }));
      await createAndDispatchNotification({
        recipientId: complaint.citizen?._id || complaint.citizen,
        complaint,
        title: `Escalated to Administration: ${complaint.complaintId}`,
        message: `Your complaint "${complaint.title}" has been escalated to Platform Administration.`,
        notificationType: "complaint_escalated",
        deduplicationKey: `dst_esc_cit:${complaint._id}:L${complaint.escalationLevel}`,
        actionRoute: "My Complaints",
        preferenceKey: "emailEscalations",
      });
      const updated = await populateComplaint(Complaint.findById(complaint._id));
      return res.status(200).json({
        success: true,
        message: "Complaint escalated to Platform Admin.",
        complaint: updated,
      });
    }

    const cleanRemarks = typeof remarks === "string" ? remarks.trim() : "";
    if (!cleanRemarks) {
      return res.status(400).json({
        success: false,
        message: "Resolution remarks are required.",
      });
    }
    if (cleanRemarks.length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Resolution remarks cannot exceed 2000 characters.",
      });
    }

    complaint.status = "Verified Resolved";
    complaint.reviewedBy = req.user._id;
    complaint.reviewedAt = new Date();
    complaint.reviewRemarks = cleanRemarks;
    complaint.authorityResolution = {
      message: cleanRemarks,
      evidence: complaint.authorityResolution?.evidence || [],
      submittedAt: new Date(),
      submittedBy: req.user._id,
    };
    complaint.timeline.push({
      action: "District Resolution Recorded",
      description: cleanRemarks,
      performedBy: req.user._id,
      performedByRole: "district_authority",
    });

    await complaint.save();
    await awardPointForResolvedComplaint(complaint);
    await createAndDispatchNotification({
      recipientId: complaint.citizen?._id || complaint.citizen,
      complaint,
      title: `Complaint Resolved: ${complaint.complaintId}`,
      message: `District Authority resolved "${complaint.title}". Please review and submit feedback.`,
      notificationType: "complaint_resolved",
      deduplicationKey: `dst_res_cit:${complaint._id}:${complaint.timeline.length}`,
      actionRoute: "My Complaints",
      preferenceKey: "emailStatusUpdates",
      emailConfig: {
        subject: `[NagrikX] Complaint Resolved — ${complaint.complaintId}`,
        heading: "Complaint Resolved by District Authority",
        summary: `Your complaint ${complaint.complaintId} ("${complaint.title}") has been resolved by District Authority.`,
      },
    });
    const updated = await populateComplaint(Complaint.findById(complaint._id));
    return res.status(200).json({
      success: true,
      message: "Complaint marked Verified Resolved by District Authority.",
      complaint: updated,
    });
  } catch (error) {
    console.error("District action error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to process district action.",
    });
  }
};

const getDistrictAnalytics = async (req, res) => {
  try {
    const scope = await buildComplaintScopeQuery(req.user);

    const [
      byDepartment,
      byCategory,
      byStatus,
      byPriority,
      hotspots,
      complaints,
    ] = await Promise.all([
      Complaint.aggregate([
        { $match: scope },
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
      Complaint.aggregate([
        { $match: scope },
        { $group: { _id: "$category", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Complaint.aggregate([
        { $match: scope },
        { $group: { _id: "$status", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Complaint.aggregate([
        { $match: scope },
        { $group: { _id: "$priority", count: { $sum: 1 } } },
      ]),
      Complaint.aggregate([
        { $match: scope },
        {
          $group: {
            _id: "$location.address",
            count: { $sum: 1 },
            unresolved: {
              $sum: {
                $cond: [{ $not: { $in: ["$status", CLOSED_STATUSES] } }, 1, 0],
              },
            },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ]),
      req.query.format === "csv"
        ? Complaint.find(scope)
            .populate("assignedOfficer", "name email role")
            .sort({ createdAt: -1 })
            .limit(5000)
            .lean()
        : Promise.resolve([]),
    ]);

    if (req.query.format === "csv") {
      return sendCsvResponse(
        res,
        "nagrikx-district-report.csv",
        [
          "Complaint ID",
          "Title",
          "Category",
          "Department",
          "Status",
          "Priority",
          "Location",
          "Assigned Officer",
          "Escalation Level",
          "Due Date",
          "Created At",
        ],
        complaints.map((c) => [
          c.complaintId,
          c.title,
          c.category,
          c.assignedDepartment,
          c.status,
          c.priority || "Medium",
          c.location?.address || "",
          c.assignedOfficer?.name || "Unassigned",
          c.escalationLevel || 0,
          c.dueDate ? new Date(c.dueDate).toISOString() : "",
          c.createdAt ? new Date(c.createdAt).toISOString() : "",
        ])
      );
    }

    const total = byStatus.reduce((sum, r) => sum + r.count, 0);
    const resolvedTotal = byStatus
      .filter((r) => RESOLVED_STATUSES.includes(r._id))
      .reduce((sum, r) => sum + r.count, 0);

    return res.status(200).json({
      success: true,
      summary: {
        total,
        resolvedTotal,
        resolutionRate: total > 0 ? Math.round((resolvedTotal / total) * 100) : 0,
      },
      byDepartment,
      byCategory,
      byStatus,
      byPriority,
      hotspots,
    });
  } catch (error) {
    console.error("District analytics error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to generate district analytics.",
    });
  }
};

module.exports = {
  getFieldOverview,
  getFieldComplaints,
  getFieldComplaintDetail,
  acceptFieldComplaint,
  addFieldProgress,
  requestAdditionalInfo,
  submitFieldResolution,
  escalateFieldComplaint,
  getSeniorOverview,
  getSeniorComplaints,
  getSeniorComplaintDetail,
  getSeniorOfficers,
  assignSeniorComplaint,
  reviewSeniorResolution,
  escalateSeniorComplaint,
  getSeniorReport,
  getDistrictOverview,
  getDistrictComplaints,
  getDistrictComplaintDetail,
  getDistrictOfficers,
  updateDistrictComplaintPriority,
  reassignDistrictComplaint,
  districtComplaintAction,
  getDistrictAnalytics,
};
