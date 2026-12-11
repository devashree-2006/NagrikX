const isValidObjectId = (value) =>
  typeof value === "string" && /^[0-9a-fA-F]{24}$/.test(value);

/**
 * Safely coerce user-controlled query/body text fields without accepting objects/operators.
 */
const asCleanString = (value) =>
  typeof value === "string" ? value.trim() : "";

const parsePagination = (query = {}, defaultLimit = 15, maxLimit = 50) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
};

module.exports = {
  isValidObjectId,
  asCleanString,
  parsePagination,
};
