const User = require("../models/User");
const { normalizeRole } = require("../middleware/roleMiddleware");

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildExactInsensitiveRegex = (value) =>
  new RegExp(`^${escapeRegex(value.trim())}$`, "i");

const buildContainsInsensitiveRegex = (value) =>
  new RegExp(escapeRegex(value.trim()), "i");

/**
 * Build a MongoDB filter restricting complaint visibility to the user's role & jurisdiction.
 */
const buildComplaintScopeQuery = async (user) => {
  const role = normalizeRole(user.role);

  if (role === "admin") {
    return {};
  }

  if (role === "citizen") {
    return { citizen: user._id };
  }

  if (role === "field_officer") {
    return { assignedOfficer: user._id };
  }

  if (role === "senior_officer") {
    const subordinateOfficers = await User.find({
      reportsTo: user._id,
      role: { $in: ["field_officer", "officer"] },
    }).select("_id");

    const officerIds = [
      user._id,
      ...subordinateOfficers.map((officer) => officer._id),
    ];

    const dept = (user.department || "").trim();
    const area = (user.administrativeArea || "").trim();

    const orConditions = [{ assignedOfficer: { $in: officerIds } }];

    if (dept && area) {
      const areaRegex = buildContainsInsensitiveRegex(area);
      orConditions.push({
        assignedDepartment: buildExactInsensitiveRegex(dept),
        $or: [
          { administrativeArea: buildExactInsensitiveRegex(area) },
          { "location.address": areaRegex },
        ],
      });
    } else if (dept) {
      orConditions.push({
        assignedDepartment: buildExactInsensitiveRegex(dept),
      });
    } else if (area) {
      const areaRegex = buildContainsInsensitiveRegex(area);
      orConditions.push({
        $or: [
          { administrativeArea: buildExactInsensitiveRegex(area) },
          { "location.address": areaRegex },
        ],
      });
    }

    return { $or: orConditions };
  }

  if (role === "district_authority") {
    const area = (user.administrativeArea || "").trim();
    if (!area) {
      // Never grant unrestricted district access if no area is configured
      return { _id: null };
    }

    const districtOfficers = await User.find({
      administrativeArea: buildExactInsensitiveRegex(area),
      role: { $in: ["field_officer", "senior_officer", "officer"] },
    }).select("_id");

    const districtOfficerIds = districtOfficers.map((o) => o._id);
    const areaContainsRegex = buildContainsInsensitiveRegex(area);
    const areaExactRegex = buildExactInsensitiveRegex(area);

    const orConditions = [
      { administrativeArea: areaExactRegex },
      { "location.address": areaContainsRegex },
    ];

    if (districtOfficerIds.length > 0) {
      orConditions.push({ assignedOfficer: { $in: districtOfficerIds } });
    }

    return { $or: orConditions };
  }

  return { _id: null };
};

/**
 * Build a MongoDB filter for listing authority officers visible to Senior Officer / District Authority.
 */
const buildOfficerScopeQuery = (user) => {
  const role = normalizeRole(user.role);

  if (role === "admin") {
    return {
      role: { $in: ["field_officer", "senior_officer", "district_authority", "officer"] },
    };
  }

  if (role === "senior_officer") {
    const dept = (user.department || "").trim();
    const area = (user.administrativeArea || "").trim();

    const orConditions = [{ reportsTo: user._id }];
    if (dept && area) {
      orConditions.push({
        department: buildExactInsensitiveRegex(dept),
        administrativeArea: buildExactInsensitiveRegex(area),
      });
    } else if (dept) {
      orConditions.push({ department: buildExactInsensitiveRegex(dept) });
    }

    return {
      role: { $in: ["field_officer", "officer"] },
      $or: orConditions,
    };
  }

  if (role === "district_authority") {
    const area = (user.administrativeArea || "").trim();
    if (!area) {
      return { _id: null };
    }

    return {
      role: { $in: ["field_officer", "senior_officer", "officer"] },
      administrativeArea: buildExactInsensitiveRegex(area),
    };
  }

  return { _id: null };
};

module.exports = {
  escapeRegex,
  buildExactInsensitiveRegex,
  buildContainsInsensitiveRegex,
  buildComplaintScopeQuery,
  buildOfficerScopeQuery,
};
