
const crypto = require("crypto");
const AuthorityInvite = require("../models/AuthorityInvite");
const User = require("../models/User");

const {
  sendAuthorityInviteEmail
} = require("../utils/emailService");

const createAuthorityInvite = async (req, res) => {
  try {
    const {
      name,
      email,
      phone,
      role,
      department,
      administrativeArea,
      reportsTo
    } = req.body || {};

    // Validate input types
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof phone !== "string" ||
      typeof role !== "string" ||
      typeof department !== "string" ||
      typeof administrativeArea !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide valid invitation details."
      });
    }

    // Clean input values
    const cleanName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();
    const cleanDepartment = department.trim();
    const cleanArea = administrativeArea.trim();

    // Validate required fields
    if (
      !cleanName ||
      !normalizedEmail ||
      !cleanPhone ||
      !cleanDepartment ||
      !cleanArea
    ) {
      return res.status(400).json({
        success: false,
        message: "All required fields must be filled in."
      });
    }

    // Validate email
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address."
      });
    }

    // Validate field lengths
    if (
      cleanName.length > 100 ||
      cleanPhone.length > 20 ||
      cleanDepartment.length > 100 ||
      cleanArea.length > 150
    ) {
      return res.status(400).json({
        success: false,
        message: "One or more fields exceed the allowed length."
      });
    }

    // Allowed authority roles
    const allowedRoles = [
      "field_officer",
      "senior_officer",
      "district_authority"
    ];

    if (!allowedRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        message: "Invalid authority role."
      });
    }

    // Validate optional supervisor ID
    let supervisorId = null;

    if (reportsTo !== undefined && reportsTo !== null && reportsTo !== "") {
      if (
        typeof reportsTo !== "string" ||
        !/^[0-9a-fA-F]{24}$/.test(reportsTo)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid supervisor ID."
        });
      }

      const supervisor = await User.findOne({
        _id: reportsTo,
        accountStatus: "active",
        role: {
          $in: ["senior_officer", "district_authority", "admin"]
        }
      });

      if (!supervisor) {
        return res.status(400).json({
          success: false,
          message: "The selected supervisor is not valid."
        });
      }

      supervisorId = supervisor._id;
    }

    // Check existing account
    const existingUser = await User.findOne({
      email: normalizedEmail
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists."
      });
    }

    // Check pending invitation
    const pendingInvite = await AuthorityInvite.findOne({
      email: normalizedEmail,
      acceptedAt: null,
      expiresAt: { $gt: new Date() }
    });

    if (pendingInvite) {
      return res.status(409).json({
        success: false,
        message: "A pending invitation already exists for this email."
      });
    }

    // Generate secure invitation token
    const rawToken = crypto.randomBytes(32).toString("hex");

    const tokenHash = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");

    // Create invitation
    const invite = await AuthorityInvite.create({
      name: cleanName,
      email: normalizedEmail,
      phone: cleanPhone,
      role,
      department: cleanDepartment,
      administrativeArea: cleanArea,
      reportsTo: supervisorId,
      tokenHash,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      invitedBy: req.user._id
    });

    // Send invitation email
    try {
      await sendAuthorityInviteEmail({
        email: normalizedEmail,
        name: cleanName,
        role,
        token: rawToken
      });
    } catch (emailError) {
      await AuthorityInvite.deleteOne({
        _id: invite._id
      });

      throw emailError;
    }

    // Never expose the raw invitation token
    return res.status(201).json({
      success: true,
      message: "Authority invitation created and email sent successfully.",
      invitationId: invite._id,
      expiresAt: invite.expiresAt
    });

  } catch (error) {
    // Avoid logging Axios request configuration or API credentials
    console.error(
      "Create authority invitation error:",
      error.response?.data || error.message
    );

    return res.status(500).json({
      success: false,
      message: "Unable to create authority invitation."
    });
  }
};

module.exports = {
  createAuthorityInvite
};
