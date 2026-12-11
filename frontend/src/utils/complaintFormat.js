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
