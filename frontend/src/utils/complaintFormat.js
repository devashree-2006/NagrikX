export const formatDateTime = (value) => {
  if (!value) return "Not set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not set";
  return date.toLocaleString();
};

export const formatDate = (value) => {
  if (!value) return "Not set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not set";
  return date.toLocaleDateString();
};

export const isComplaintOverdue = (complaint) => {
  if (!complaint?.dueDate) return false;
  if (["Verified Resolved", "Resolved", "Rejected"].includes(complaint.status)) {
    return false;
  }
  return new Date(complaint.dueDate) < new Date();
};

/**
 * Plain-language summary explaining current status, next stage, and whether citizen action is needed.
 */
export const getCitizenGuidance = (complaint) => {
  if (!complaint) {
    return {
      summary: "",
      nextStep: "",
      actionRequired: false,
      actionLabel: "",
    };
  }

  const hasOpenInfoRequest = (complaint.infoRequests || []).some(
    (req) => !req.response
  );
  if (hasOpenInfoRequest) {
    return {
      summary: "The assigned officer needs a clarification from you to proceed.",
      nextStep: "Reply to the information request below so field work can continue.",
      actionRequired: true,
      actionLabel: "Response Requested",
    };
  }

  const map = {
    Submitted: {
      summary: "Your complaint is safely registered in our system.",
      nextStep: "An administrator or department supervisor will verify details and route it to an officer.",
    },
    "Under Review": {
      summary: "Your complaint is being checked by civic staff.",
      nextStep: "It will soon be verified and assigned to the appropriate department.",
    },
    "Under Verification": {
      summary: "Your complaint details are under verification.",
      nextStep: "Once confirmed, a department supervisor will assign an officer.",
    },
    Verified: {
      summary: "Your grievance has been verified as valid.",
      nextStep: `A supervisor in ${complaint.assignedDepartment || "the assigned department"} will assign a Field Officer shortly.`,
    },
    Assigned: {
      summary: "A Field Officer has been assigned to your complaint.",
      nextStep: "The officer will review the location and begin inspection work.",
    },
    "In Progress": {
      summary: "Field work is actively underway on your grievance.",
      nextStep: "Once completed, the officer will submit a resolution report for verification.",
    },
    "Resolution Submitted": {
      summary: "The Field Officer has submitted a resolution report.",
      nextStep: "A Senior Officer is reviewing the work to confirm it is properly resolved.",
    },
    Reopened: {
      summary: "Your complaint has been reopened for further action.",
      nextStep: "Supervising authorities are reviewing your concern and assigning follow-up work.",
    },
    Escalated: {
      summary: "Your complaint has been escalated for higher-level attention.",
      nextStep: "A Senior Officer, District Authority, or Platform Admin is overseeing priority resolution.",
    },
    "Verified Resolved": {
      summary: "Your complaint has been verified and marked Resolved.",
      nextStep: complaint.citizenReviewedAt
        ? "Thank you for sharing your rating and feedback."
        : "Please rate the resolution or request reopening if the issue persists.",
      actionRequired: !complaint.citizenReviewedAt,
      actionLabel: !complaint.citizenReviewedAt ? "Share Feedback" : "",
    },
    Resolved: {
      summary: "Your complaint has been marked Resolved.",
      nextStep: complaint.citizenReviewedAt
        ? "Thank you for sharing your rating and feedback."
        : "Please rate the resolution or request reopening if the issue persists.",
      actionRequired: !complaint.citizenReviewedAt,
      actionLabel: !complaint.citizenReviewedAt ? "Share Feedback" : "",
    },
    Rejected: {
      summary: "This complaint was closed as invalid or duplicate during review.",
      nextStep: "See the rejection reason below or submit a new complaint if you have additional evidence.",
    },
  };

  const entry = map[complaint.status] || {
    summary: `Current status: ${complaint.status}`,
    nextStep: "Updates will appear in your timeline as staff take action.",
  };

  return {
    actionRequired: false,
    actionLabel: "",
    ...entry,
  };
};

export const formatRoleLabel = (role) => {
  const map = {
    admin: "Platform Administrator",
    district_authority: "District Authority",
    senior_officer: "Senior Officer",
    field_officer: "Field Officer",
    officer: "Assigned Officer",
    citizen: "Citizen",
    system: "Automated SLA Monitor",
  };
  return map[role] || String(role || "Staff").replace(/_/g, " ");
};

export const formatReadableActivityAction = (action) => {
  const raw = String(action || "").trim();
  const map = {
    "Complaint Submitted": "Submitted a new grievance",
    "Complaint Verified": "Verified grievance details",
    "Complaint Rejected": "Rejected invalid complaint",
    "Complaint Assigned": "Assigned complaint to department/officer",
    "Priority Updated": "Updated priority or SLA deadline",
    "Complaint Escalated": "Escalated complaint for urgent action",
    "Assignment Accepted": "Accepted field assignment",
    "Progress Updated": "Added field progress update",
    "Information Requested": "Requested additional details from citizen",
    "Citizen Info Response": "Citizen replied with additional details",
    "Resolution Submitted": "Submitted completion report for approval",
    "Resolution Approved": "Approved resolution and closed case",
    "Resolution Returned": "Returned resolution for rework",
    "Complaint Reopened": "Reopened complaint for follow-up",
    "SLA Auto-Escalated": "Escalated automatically due to SLA breach",
  };
  return map[raw] || raw || "Updated complaint";
};

export const formatRemainingSla = (dueDate, status) => {
  if (["Verified Resolved", "Resolved", "Rejected"].includes(status)) {
    return { state: "closed", label: "Completed" };
  }
  if (!dueDate) {
    return { state: "none", label: "No SLA target set" };
  }
  const dueMs = new Date(dueDate).getTime();
  if (Number.isNaN(dueMs)) {
    return { state: "none", label: "No SLA target set" };
  }
  const diffMs = dueMs - Date.now();
  const absHours = Math.max(1, Math.round(Math.abs(diffMs) / (60 * 60 * 1000)));
  const formatSpan = (hrs) => {
    if (hrs < 24) return `${hrs}h`;
    const days = Math.floor(hrs / 24);
    const remH = hrs % 24;
    return remH > 0 ? `${days}d ${remH}h` : `${days}d`;
  };

  if (diffMs < 0) {
    return { state: "overdue", label: `Overdue by ${formatSpan(absHours)}` };
  }
  if (diffMs <= 24 * 60 * 60 * 1000) {
    return { state: "due_soon", label: `Due in ${formatSpan(absHours)}` };
  }
  return { state: "on_track", label: `${formatSpan(absHours)} remaining` };
};

export const getAdminRecommendedAction = (complaint) => {
  if (!complaint) {
    return {
      label: "Inspect Complaint",
      panel: "",
      guidance: "Review complaint details.",
    };
  }
  if (complaint.status === "Escalated") {
    return {
      label: "Review Escalation",
      panel: "assign",
      guidance: "Escalated grievance needs supervisor/district reassignment or priority action.",
    };
  }
  if (
    ["Submitted", "Under Review", "Under Verification", "Reopened"].includes(
      complaint.status
    )
  ) {
    return {
      label: "Verify Complaint",
      panel: "verify",
      guidance: "Confirm category, check AI routing, and approve before officer dispatch.",
    };
  }
  if (complaint.status === "Verified" || !complaint.assignedOfficer) {
    return {
      label: "Assign Department",
      panel: "assign",
      guidance: "Assign a responsible department and officer so field work can begin.",
    };
  }
  if (isComplaintOverdue(complaint)) {
    return {
      label: "Review Escalation",
      panel: "priority",
      guidance: "Target SLA deadline passed. Reassign officer, adjust SLA, or escalate.",
    };
  }
  return {
    label: "Inspect Complaint",
    panel: "",
    guidance: "Monitor ongoing departmental progress and status timeline.",
  };
};
