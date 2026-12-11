const Complaint = require("../models/Complaint");
const User = require("../models/User");
const { normalizeRole } = require("../middleware/roleMiddleware");
const {
  buildComplaintScopeQuery,
  buildOfficerScopeQuery,
  buildExactInsensitiveRegex,
  buildContainsInsensitiveRegex,
} = require("../utils/jurisdiction");
const { sendCsvDownload } = require("../utils/csvHelper");
const { asCleanString } = require("../utils/requestSanitizers");

const RESOLVED_STATUSES = ["Verified Resolved", "Resolved"];
const CLOSED_STATUSES = ["Verified Resolved", "Resolved", "Rejected"];
const PENDING_VERIFICATION_STATUSES = [
  "Submitted",
  "Under Review",
  "Under Verification",
];
const IN_PROGRESS_STATUSES = [
  "Assigned",
  "In Progress",
  "Resolution Submitted",
  "Reopened",
];

const VALID_PRESETS = ["today", "7d", "30d", "90d", "year", "custom", "all"];
const VALID_GRANULARITIES = ["auto", "day", "week", "month"];
const VALID_EXPORT_TYPES = [
  "summary",
  "departments",
  "categories",
  "authorities",
  "sla",
];

const combineFilters = (...parts) => {
  const valid = parts.filter(
    (part) => part && typeof part === "object" && Object.keys(part).length > 0
  );
  if (valid.length === 0) return {};
  if (valid.length === 1) return valid[0];
  return { $and: valid };
};

const parseDateBoundary = (raw, isEnd) => {
  const str = String(raw || "").trim();
  if (!str) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return new Date(`${str}T${isEnd ? "23:59:59.999" : "00:00:00.000"}Z`);
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return "INVALID";
  if (isEnd) {
    d.setUTCHours(23, 59, 59, 999);
  }
  return d;
};

const parseDateRange = (query) => {
  const preset = String(query.preset || "all").toLowerCase();
  if (!VALID_PRESETS.includes(preset)) {
    return { error: "Invalid date range preset." };
  }

  const now = new Date();
  const startOfToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
  );
  const endOfToday = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 23, 59, 59, 999)
  );

  if (preset === "all") {
    return { preset, startDate: null, endDate: null };
  }

  if (preset === "today") {
    return { preset, startDate: startOfToday, endDate: endOfToday };
  }

  if (preset === "7d") {
    const start = new Date(startOfToday);
    start.setUTCDate(start.getUTCDate() - 6);
    return { preset, startDate: start, endDate: endOfToday };
  }

  if (preset === "30d") {
    const start = new Date(startOfToday);
    start.setUTCDate(start.getUTCDate() - 29);
    return { preset, startDate: start, endDate: endOfToday };
  }

  if (preset === "90d") {
    const start = new Date(startOfToday);
    start.setUTCDate(start.getUTCDate() - 89);
    return { preset, startDate: start, endDate: endOfToday };
  }

  if (preset === "year") {
    const start = new Date(Date.UTC(now.getUTCFullYear(), 0, 1, 0, 0, 0, 0));
    return { preset, startDate: start, endDate: endOfToday };
  }

  // preset === "custom"
  const startDate = parseDateBoundary(query.dateFrom, false);
  const endDate = parseDateBoundary(query.dateTo, true);

  if (startDate === "INVALID" || endDate === "INVALID") {
    return { error: "Invalid custom date format." };
  }

  if (startDate && endDate && startDate > endDate) {
    return { error: "Start date cannot be after end date." };
  }

  return { preset, startDate, endDate };
};

const resolveDateFormat = (granularityRaw, preset) => {
  const granularity = String(granularityRaw || "auto").toLowerCase();
  if (!VALID_GRANULARITIES.includes(granularity)) {
    return { error: "Invalid granularity. Use auto, day, week, or month." };
  }

  let effective = granularity;
  if (effective === "auto") {
    if (preset === "today" || preset === "7d" || preset === "30d") {
      effective = "day";
    } else if (preset === "90d") {
      effective = "week";
    } else {
      effective = "month";
    }
  }

  const formatMap = {
    day: "%Y-%m-%d",
    week: "%G-W%V",
    month: "%Y-%m",
  };

  return { granularity: effective, dateFormat: formatMap[effective] };
};

const buildOptionalCriteria = (query, dateRange) => {
  const conditions = [];

  if (dateRange.startDate || dateRange.endDate) {
    const createdFilter = {};
    if (dateRange.startDate) createdFilter.$gte = dateRange.startDate;
    if (dateRange.endDate) createdFilter.$lte = dateRange.endDate;
    conditions.push({ createdAt: createdFilter });
  }

  const statusParam = asCleanString(query.status);
  if (statusParam && statusParam !== "All") {
    if (statusParam === "Resolved") {
      conditions.push({ status: { $in: RESOLVED_STATUSES } });
    } else {
      conditions.push({ status: statusParam });
    }
  }

  const categoryParam = asCleanString(query.category);
  if (categoryParam && categoryParam !== "All") {
    conditions.push({ category: categoryParam });
  }

  const deptParam = asCleanString(query.department);
  if (deptParam && deptParam !== "All") {
    conditions.push({
      assignedDepartment: buildExactInsensitiveRegex(deptParam),
    });
  }

  const areaParam = asCleanString(query.administrativeArea);
  if (areaParam) {
    const areaRegex = buildContainsInsensitiveRegex(areaParam);
    conditions.push({
      $or: [{ administrativeArea: areaRegex }, { "location.address": areaRegex }],
    });
  }

  return conditions.length > 0 ? { $and: conditions } : {};
};

const buildAuthorityPerformance = async (user, matchFilter) => {
  const officerScope = buildOfficerScopeQuery(user);
  const officers = await User.find(officerScope)
    .select("name email role department administrativeArea accountStatus")
    .sort({ role: 1, name: 1 })
    .lean();

  if (officers.length === 0) return [];

  const officerIds = officers.map((o) => o._id);
  const now = new Date();
  const includeEmail = normalizeRole(user.role) === "admin";

  const aggRows = await Complaint.aggregate([
    {
      $match: combineFilters(matchFilter, {
        assignedOfficer: { $in: officerIds },
      }),
    },
    {
      $addFields: {
        resolvedTimestamp: {
          $ifNull: [
            "$reviewedAt",
            { $ifNull: ["$authorityResolution.submittedAt", "$updatedAt"] },
          ],
        },
        reassignmentCountForDoc: {
          $size: {
            $filter: {
              input: { $ifNull: ["$timeline", []] },
              as: "ev",
              cond: {
                $in: [
                  "$$ev.action",
                  ["Complaint Reassigned", "District Authority Assignment"],
                ],
              },
            },
          },
        },
      },
    },
    {
      $group: {
        _id: "$assignedOfficer",
        assignedCount: { $sum: 1 },
        resolvedCount: {
          $sum: { $cond: [{ $in: ["$status", RESOLVED_STATUSES] }, 1, 0] },
        },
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
        escalatedCount: {
          $sum: { $cond: [{ $gt: ["$escalationLevel", 0] }, 1, 0] },
        },
        reassignedCount: { $sum: "$reassignmentCountForDoc" },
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
        slaEvaluatedCount: {
          $sum: { $cond: [{ $ne: ["$dueDate", null] }, 1, 0] },
        },
        slaCompliantCount: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $ne: ["$dueDate", null] },
                  {
                    $or: [
                      {
                        $and: [
                          { $in: ["$status", RESOLVED_STATUSES] },
                          { $lte: ["$resolvedTimestamp", "$dueDate"] },
                        ],
                      },
                      {
                        $and: [
                          { $not: { $in: ["$status", CLOSED_STATUSES] } },
                          { $gte: ["$dueDate", now] },
                        ],
                      },
                    ],
                  },
                ],
              },
              1,
              0,
            ],
          },
        },
        avgResolutionHours: {
          $avg: {
            $cond: [
              { $in: ["$status", RESOLVED_STATUSES] },
              {
                $divide: [
                  { $subtract: ["$resolvedTimestamp", "$createdAt"] },
                  3600000,
                ],
              },
              null,
            ],
          },
        },
      },
    },
  ]);

  const map = new Map();
  aggRows.forEach((row) => map.set(String(row._id), row));

  return officers.map((o) => {
    const s = map.get(String(o._id)) || {};
    const assigned = s.assignedCount || 0;
    const resolved = s.resolvedCount || 0;
    const slaEvaluated = s.slaEvaluatedCount || 0;
    const slaCompliant = s.slaCompliantCount || 0;

    return {
      id: o._id,
      name: o.name,
      ...(includeEmail ? { email: o.email } : {}),
      role: o.role,
      department: o.department || "Unassigned",
      administrativeArea: o.administrativeArea || "—",
      accountStatus: o.accountStatus,
      assignedCount: assigned,
      resolvedCount: resolved,
      pendingCount: s.pendingCount || 0,
      inProgressCount: s.inProgressCount || 0,
      overdueCount: s.overdueCount || 0,
      escalatedCount: s.escalatedCount || 0,
      reassignedCount: s.reassignedCount || 0,
      avgResolutionHours:
        typeof s.avgResolutionHours === "number"
          ? Math.round(s.avgResolutionHours * 10) / 10
          : null,
      resolutionRate: assigned > 0 ? Math.round((resolved / assigned) * 100) : 0,
      slaComplianceRate:
        slaEvaluated > 0 ? Math.round((slaCompliant / slaEvaluated) * 100) : null,
    };
  });
};

// ============================================================================
// GET /api/analytics/reports
// ============================================================================
const getAnalyticsReports = async (req, res) => {
  try {
    const dateRange = parseDateRange(req.query);
    if (dateRange.error) {
      return res.status(400).json({ success: false, message: dateRange.error });
    }

    const gran = resolveDateFormat(req.query.granularity, dateRange.preset);
    if (gran.error) {
      return res.status(400).json({ success: false, message: gran.error });
    }

    const scope = await buildComplaintScopeQuery(req.user);
    const optionalFilter = buildOptionalCriteria(req.query, dateRange);
    const matchFilter = combineFilters(scope, optionalFilter);
    const now = new Date();

    const [facetResult, authorityPerformance] = await Promise.all([
      Complaint.aggregate([
        { $match: matchFilter },
        {
          $addFields: {
            resolvedTimestamp: {
              $ifNull: [
                "$reviewedAt",
                { $ifNull: ["$authorityResolution.submittedAt", "$updatedAt"] },
              ],
            },
          },
        },
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  total: { $sum: 1 },
                  pendingVerification: {
                    $sum: {
                      $cond: [
                        { $in: ["$status", PENDING_VERIFICATION_STATUSES] },
                        1,
                        0,
                      ],
                    },
                  },
                  verified: {
                    $sum: { $cond: [{ $eq: ["$status", "Verified"] }, 1, 0] },
                  },
                  inProgress: {
                    $sum: {
                      $cond: [{ $in: ["$status", IN_PROGRESS_STATUSES] }, 1, 0],
                    },
                  },
                  resolved: {
                    $sum: {
                      $cond: [{ $in: ["$status", RESOLVED_STATUSES] }, 1, 0],
                    },
                  },
                  rejected: {
                    $sum: { $cond: [{ $eq: ["$status", "Rejected"] }, 1, 0] },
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
                  escalatedLevel1: {
                    $sum: { $cond: [{ $eq: ["$escalationLevel", 1] }, 1, 0] },
                  },
                  escalatedLevel2: {
                    $sum: { $cond: [{ $eq: ["$escalationLevel", 2] }, 1, 0] },
                  },
                  escalatedLevel3: {
                    $sum: { $cond: [{ $gte: ["$escalationLevel", 3] }, 1, 0] },
                  },
                  slaEvaluated: {
                    $sum: { $cond: [{ $ne: ["$dueDate", null] }, 1, 0] },
                  },
                  slaCompliant: {
                    $sum: {
                      $cond: [
                        {
                          $and: [
                            { $ne: ["$dueDate", null] },
                            {
                              $or: [
                                {
                                  $and: [
                                    { $in: ["$status", RESOLVED_STATUSES] },
                                    { $lte: ["$resolvedTimestamp", "$dueDate"] },
                                  ],
                                },
                                {
                                  $and: [
                                    { $not: { $in: ["$status", CLOSED_STATUSES] } },
                                    { $gte: ["$dueDate", now] },
                                  ],
                                },
                              ],
                            },
                          ],
                        },
                        1,
                        0,
                      ],
                    },
                  },
                  avgResolutionHours: {
                    $avg: {
                      $cond: [
                        { $in: ["$status", RESOLVED_STATUSES] },
                        {
                          $divide: [
                            { $subtract: ["$resolvedTimestamp", "$createdAt"] },
                            3600000,
                          ],
                        },
                        null,
                      ],
                    },
                  },
                },
              },
            ],
            byStatus: [
              { $group: { _id: "$status", count: { $sum: 1 } } },
              { $sort: { count: -1 } },
            ],
            byCategory: [
              {
                $group: {
                  _id: "$category",
                  total: { $sum: 1 },
                  resolved: {
                    $sum: { $cond: [{ $in: ["$status", RESOLVED_STATUSES] }, 1, 0] },
                  },
                },
              },
              { $sort: { total: -1 } },
            ],
            byDepartment: [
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
                            [...PENDING_VERIFICATION_STATUSES, "Verified", "Assigned"],
                          ],
                        },
                        1,
                        0,
                      ],
                    },
                  },
                  resolved: {
                    $sum: { $cond: [{ $in: ["$status", RESOLVED_STATUSES] }, 1, 0] },
                  },
                  escalated: {
                    $sum: { $cond: [{ $gt: ["$escalationLevel", 0] }, 1, 0] },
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
              { $sort: { total: -1 } },
            ],
            escalationLevels: [
              {
                $group: {
                  _id: {
                    $cond: [
                      { $gte: ["$escalationLevel", 3] },
                      "Level 3+ (Admin)",
                      {
                        $cond: [
                          { $eq: ["$escalationLevel", 2] },
                          "Level 2 (District)",
                          {
                            $cond: [
                              { $eq: ["$escalationLevel", 1] },
                              "Level 1 (Senior)",
                              "Not Escalated",
                            ],
                          },
                        ],
                      },
                    ],
                  },
                  count: { $sum: 1 },
                },
              },
              { $sort: { _id: 1 } },
            ],
            submissionTrends: [
              {
                $group: {
                  _id: {
                    $dateToString: {
                      format: gran.dateFormat,
                      date: "$createdAt",
                    },
                  },
                  submitted: { $sum: 1 },
                  escalated: {
                    $sum: { $cond: [{ $gt: ["$escalationLevel", 0] }, 1, 0] },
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
                  slaCompliant: {
                    $sum: {
                      $cond: [
                        {
                          $and: [
                            { $ne: ["$dueDate", null] },
                            {
                              $or: [
                                {
                                  $and: [
                                    { $in: ["$status", RESOLVED_STATUSES] },
                                    { $lte: ["$resolvedTimestamp", "$dueDate"] },
                                  ],
                                },
                                {
                                  $and: [
                                    { $not: { $in: ["$status", CLOSED_STATUSES] } },
                                    { $gte: ["$dueDate", now] },
                                  ],
                                },
                              ],
                            },
                          ],
                        },
                        1,
                        0,
                      ],
                    },
                  },
                },
              },
              { $sort: { _id: 1 } },
            ],
            resolutionTrends: [
              { $match: { status: { $in: RESOLVED_STATUSES } } },
              {
                $group: {
                  _id: {
                    $dateToString: {
                      format: gran.dateFormat,
                      date: "$resolvedTimestamp",
                    },
                  },
                  resolved: { $sum: 1 },
                },
              },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ]),
      buildAuthorityPerformance(req.user, matchFilter),
    ]);

    const facet = facetResult[0] || {};
    const rawSummary = facet.summary?.[0] || {};
    const total = rawSummary.total || 0;
    const resolved = rawSummary.resolved || 0;
    const slaEvaluated = rawSummary.slaEvaluated || 0;
    const slaCompliant = rawSummary.slaCompliant || 0;

    const summary = {
      total,
      pendingVerification: rawSummary.pendingVerification || 0,
      verified: rawSummary.verified || 0,
      inProgress: rawSummary.inProgress || 0,
      resolved,
      rejected: rawSummary.rejected || 0,
      escalated: rawSummary.escalated || 0,
      overdue: rawSummary.overdue || 0,
      escalatedLevel1: rawSummary.escalatedLevel1 || 0,
      escalatedLevel2: rawSummary.escalatedLevel2 || 0,
      escalatedLevel3: rawSummary.escalatedLevel3 || 0,
      avgResolutionHours:
        typeof rawSummary.avgResolutionHours === "number"
          ? Math.round(rawSummary.avgResolutionHours * 10) / 10
          : 0,
      resolutionRate: total > 0 ? Math.round((resolved / total) * 100) : 0,
      slaComplianceRate:
        slaEvaluated > 0 ? Math.round((slaCompliant / slaEvaluated) * 100) : 0,
    };

    // Merge submission + resolution + SLA trend buckets cleanly
    const trendMap = new Map();
    (facet.submissionTrends || []).forEach((row) => {
      trendMap.set(row._id, {
        period: row._id,
        submitted: row.submitted || 0,
        resolved: 0,
        escalated: row.escalated || 0,
        overdue: row.overdue || 0,
        slaCompliant: row.slaCompliant || 0,
      });
    });
    (facet.resolutionTrends || []).forEach((row) => {
      const existing = trendMap.get(row._id) || {
        period: row._id,
        submitted: 0,
        resolved: 0,
        escalated: 0,
        overdue: 0,
        slaCompliant: 0,
      };
      existing.resolved = row.resolved || 0;
      trendMap.set(row._id, existing);
    });

    const trends = Array.from(trendMap.values()).sort((a, b) =>
      a.period.localeCompare(b.period)
    );

    const byDepartment = (facet.byDepartment || []).map((d) => ({
      department: d._id || "Unassigned",
      total: d.total || 0,
      pending: d.pending || 0,
      resolved: d.resolved || 0,
      escalated: d.escalated || 0,
      overdue: d.overdue || 0,
      resolutionRate: d.total > 0 ? Math.round((d.resolved / d.total) * 100) : 0,
    }));

    const byCategory = (facet.byCategory || []).map((c) => ({
      category: c._id || "Other",
      total: c.total || 0,
      resolved: c.resolved || 0,
      resolutionRate: c.total > 0 ? Math.round((c.resolved / c.total) * 100) : 0,
    }));

    return res.status(200).json({
      success: true,
      meta: {
        role: normalizeRole(req.user.role),
        preset: dateRange.preset,
        granularity: gran.granularity,
        startDate: dateRange.startDate,
        endDate: dateRange.endDate,
      },
      summary,
      trends,
      byStatus: facet.byStatus || [],
      byCategory,
      byDepartment,
      escalationLevels: facet.escalationLevels || [],
      authorityPerformance,
    });
  } catch (error) {
    console.error("Analytics reports error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to generate analytics report.",
    });
  }
};

// ============================================================================
// GET /api/analytics/map
// ============================================================================
const getComplaintMapDistribution = async (req, res) => {
  try {
    const dateRange = parseDateRange(req.query);
    if (dateRange.error) {
      return res.status(400).json({ success: false, message: dateRange.error });
    }

    const scope = await buildComplaintScopeQuery(req.user);
    const optionalFilter = buildOptionalCriteria(req.query, dateRange);
    const matchFilter = combineFilters(scope, optionalFilter);

    const withCoordsFilter = combineFilters(matchFilter, {
      "location.coordinates.latitude": { $type: "number", $ne: null },
      "location.coordinates.longitude": { $type: "number", $ne: null },
    });

    const [totalMatching, withCoordinates, points, areaClusters] =
      await Promise.all([
        Complaint.countDocuments(matchFilter),
        Complaint.countDocuments(withCoordsFilter),
        Complaint.find(withCoordsFilter)
          .select(
            "complaintId title category assignedDepartment status priority administrativeArea location.coordinates createdAt"
          )
          .sort({ createdAt: -1 })
          .limit(500)
          .lean(),
        Complaint.aggregate([
          { $match: matchFilter },
          {
            $group: {
              _id: {
                $cond: [
                  {
                    $and: [
                      { $ne: ["$administrativeArea", null] },
                      { $ne: ["$administrativeArea", ""] },
                    ],
                  },
                  "$administrativeArea",
                  "$location.address",
                ],
              },
              count: { $sum: 1 },
              resolved: {
                $sum: { $cond: [{ $in: ["$status", RESOLVED_STATUSES] }, 1, 0] },
              },
              escalated: {
                $sum: { $cond: [{ $eq: ["$status", "Escalated"] }, 1, 0] },
              },
            },
          },
          { $sort: { count: -1 } },
          { $limit: 15 },
        ]),
      ]);

    const safePoints = points.map((p) => ({
      id: p._id,
      complaintId: p.complaintId,
      title: p.title,
      category: p.category,
      assignedDepartment: p.assignedDepartment,
      status: p.status,
      priority: p.priority || "Medium",
      area: p.administrativeArea || "Civic Zone",
      latitude: p.location?.coordinates?.latitude,
      longitude: p.location?.coordinates?.longitude,
      createdAt: p.createdAt,
    }));

    return res.status(200).json({
      success: true,
      counts: {
        totalMatching,
        withCoordinates,
        withoutCoordinates: Math.max(0, totalMatching - withCoordinates),
      },
      points: safePoints,
      areaClusters: areaClusters.map((c) => ({
        area: c._id || "Unspecified",
        count: c.count || 0,
        resolved: c.resolved || 0,
        escalated: c.escalated || 0,
      })),
    });
  } catch (error) {
    console.error("Map distribution error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load complaint map distribution.",
    });
  }
};

// ============================================================================
// GET /api/analytics/export
// ============================================================================
const exportAnalyticsCsv = async (req, res) => {
  try {
    const type = String(req.query.type || "summary").toLowerCase();
    if (!VALID_EXPORT_TYPES.includes(type)) {
      return res.status(400).json({
        success: false,
        message: "Invalid export type.",
      });
    }

    const dateRange = parseDateRange(req.query);
    if (dateRange.error) {
      return res.status(400).json({ success: false, message: dateRange.error });
    }

    const scope = await buildComplaintScopeQuery(req.user);
    const optionalFilter = buildOptionalCriteria(req.query, dateRange);
    const matchFilter = combineFilters(scope, optionalFilter);
    const now = new Date();

    if (type === "summary") {
      const rows = await Complaint.find(matchFilter)
        .select(
          "complaintId title category assignedDepartment status priority administrativeArea assignedOfficer escalationLevel dueDate createdAt"
        )
        .populate("assignedOfficer", "name role")
        .sort({ createdAt: -1 })
        .limit(5000)
        .lean();

      return sendCsvDownload(
        res,
        "nagrikx-complaints-summary.csv",
        [
          "Complaint ID",
          "Title",
          "Category",
          "Department",
          "Status",
          "Priority",
          "Administrative Area",
          "Assigned Authority",
          "Escalation Level",
          "Due Date",
          "Created At",
        ],
        rows.map((c) => [
          c.complaintId,
          c.title,
          c.category,
          c.assignedDepartment,
          c.status,
          c.priority || "Medium",
          c.administrativeArea || "—",
          c.assignedOfficer?.name || "Unassigned",
          c.escalationLevel || 0,
          c.dueDate ? new Date(c.dueDate).toISOString() : "",
          c.createdAt ? new Date(c.createdAt).toISOString() : "",
        ])
      );
    }

    if (type === "departments") {
      const rows = await Complaint.aggregate([
        { $match: matchFilter },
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
                      [...PENDING_VERIFICATION_STATUSES, "Verified", "Assigned"],
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            resolved: {
              $sum: { $cond: [{ $in: ["$status", RESOLVED_STATUSES] }, 1, 0] },
            },
            escalated: {
              $sum: { $cond: [{ $gt: ["$escalationLevel", 0] }, 1, 0] },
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
        { $sort: { total: -1 } },
      ]);

      return sendCsvDownload(
        res,
        "nagrikx-department-report.csv",
        [
          "Department",
          "Total Complaints",
          "Pending",
          "Resolved",
          "Escalated",
          "Overdue",
          "Resolution Rate (%)",
        ],
        rows.map((r) => [
          r._id || "Unassigned",
          r.total,
          r.pending,
          r.resolved,
          r.escalated,
          r.overdue,
          r.total > 0 ? Math.round((r.resolved / r.total) * 100) : 0,
        ])
      );
    }

    if (type === "categories") {
      const rows = await Complaint.aggregate([
        { $match: matchFilter },
        {
          $group: {
            _id: "$category",
            total: { $sum: 1 },
            resolved: {
              $sum: { $cond: [{ $in: ["$status", RESOLVED_STATUSES] }, 1, 0] },
            },
          },
        },
        { $sort: { total: -1 } },
      ]);

      return sendCsvDownload(
        res,
        "nagrikx-category-report.csv",
        ["Category", "Total Complaints", "Resolved", "Resolution Rate (%)"],
        rows.map((r) => [
          r._id || "Other",
          r.total,
          r.resolved,
          r.total > 0 ? Math.round((r.resolved / r.total) * 100) : 0,
        ])
      );
    }

    if (type === "authorities") {
      const rows = await buildAuthorityPerformance(req.user, matchFilter);
      return sendCsvDownload(
        res,
        "nagrikx-authority-performance.csv",
        [
          "Name",
          "Role",
          "Department",
          "Administrative Area",
          "Status",
          "Assigned",
          "Resolved",
          "Pending",
          "In Progress",
          "Overdue",
          "Escalated",
          "Reassignments",
          "Avg Resolution (Hours)",
          "SLA Compliance (%)",
          "Resolution Rate (%)",
        ],
        rows.map((a) => [
          a.name,
          a.role?.replace(/_/g, " "),
          a.department,
          a.administrativeArea,
          a.accountStatus,
          a.assignedCount,
          a.resolvedCount,
          a.pendingCount,
          a.inProgressCount,
          a.overdueCount,
          a.escalatedCount,
          a.reassignedCount,
          a.avgResolutionHours ?? "N/A",
          a.slaComplianceRate ?? "N/A",
          a.resolutionRate,
        ])
      );
    }

    // type === "sla"
    const slaRows = await Complaint.find(matchFilter)
      .select(
        "complaintId title assignedDepartment status priority escalationLevel escalationReason dueDate createdAt"
      )
      .sort({ escalationLevel: -1, dueDate: 1 })
      .limit(5000)
      .lean();

    return sendCsvDownload(
      res,
      "nagrikx-sla-escalation-report.csv",
      [
        "Complaint ID",
        "Title",
        "Department",
        "Status",
        "Priority",
        "Escalation Level",
        "Escalation Reason",
        "Due Date",
        "Is Overdue",
        "Created At",
      ],
      slaRows.map((c) => {
        const isOverdue =
          c.dueDate &&
          new Date(c.dueDate) < now &&
          !CLOSED_STATUSES.includes(c.status);
        return [
          c.complaintId,
          c.title,
          c.assignedDepartment,
          c.status,
          c.priority || "Medium",
          c.escalationLevel || 0,
          c.escalationReason || "",
          c.dueDate ? new Date(c.dueDate).toISOString() : "",
          isOverdue ? "Yes" : "No",
          c.createdAt ? new Date(c.createdAt).toISOString() : "",
        ];
      })
    );
  } catch (error) {
    console.error("Analytics export error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to export report.",
    });
  }
};

module.exports = {
  getAnalyticsReports,
  getComplaintMapDistribution,
  exportAnalyticsCsv,
};
