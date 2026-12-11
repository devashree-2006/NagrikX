const normalizeRole = (role) => {
  if (role === "officer") {
    return "field_officer";
  }
  return role;
};

/**
 * Enforce that the authenticated user holds one of the permitted roles.
 */
const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: "Access denied. Please log in first.",
    });
  }

  const normalizedUserRole = normalizeRole(req.user.role);
  const normalizedAllowed = allowedRoles.map(normalizeRole);

  if (!normalizedAllowed.includes(normalizedUserRole)) {
    return res.status(403).json({
      success: false,
      message: "You are not authorized to access this resource.",
    });
  }

  next();
};

module.exports = {
  normalizeRole,
  requireRole,
};
