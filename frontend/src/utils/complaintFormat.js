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
