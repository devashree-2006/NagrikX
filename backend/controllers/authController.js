const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

// Generate JWT token
const generateToken = (user) => {
  return jwt.sign(
    {
      id: user._id,
      role: user.role
    },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
};

// Format sanitized user payload without sensitive fields
const formatSafeUser = (user) => ({
  id: user._id,
  _id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  department: user.department || "",
  administrativeArea: user.administrativeArea || "",
  reportsTo: user.reportsTo || null,
  accountStatus: user.accountStatus || "active",
  notificationPreferences: {
    emailStatusUpdates: user.notificationPreferences?.emailStatusUpdates !== false,
    emailAssignments: user.notificationPreferences?.emailAssignments !== false,
    emailEscalations: user.notificationPreferences?.emailEscalations !== false,
    emailInfoRequests: user.notificationPreferences?.emailInfoRequests !== false,
  },
  createdAt: user.createdAt
});

// REGISTER (Citizen only)
exports.register = async (req, res) => {
  try {
    const { name, email, phone, password } = req.body || {};

    // Validate required fields & prevent non-string operator objects
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof phone !== "string" ||
      typeof password !== "string" ||
      !name.trim() ||
      !email.trim() ||
      !phone.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: "Please fill in all required fields."
      });
    }

    const cleanName = name.trim();
    const cleanEmail = email.toLowerCase().trim();
    const cleanPhone = phone.trim();

    if (cleanName.length > 100 || cleanPhone.length > 20 || cleanEmail.length > 180) {
      return res.status(400).json({
        success: false,
        message: "One or more registration fields exceed the allowed length."
      });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(cleanEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email address."
      });
    }

    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: "Password must be between 8 and 128 characters."
      });
    }

    // Check existing account
    const existingUser = await User.findOne({
      email: cleanEmail
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists."
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create user (always citizen role on public registration)
    const user = await User.create({
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      password: hashedPassword,
      role: "citizen"
    });

    const token = generateToken(user);

    return res.status(201).json({
      success: true,
      message: "Account created successfully!",
      token,
      user: formatSafeUser(user)
    });

  } catch (error) {
    console.error("Registration error:", error);

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists."
      });
    }

    return res.status(500).json({
      success: false,
      message: "Server error during registration."
    });
  }
};

// LOGIN
exports.login = async (req, res) => {
  try {
    const { email, password, portal } = req.body || {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required."
      });
    }

    const normalizedPortal =
      typeof portal === "string" ? portal.trim().toLowerCase() : "";
    if (
      normalizedPortal &&
      !["citizen", "admin", "authority"].includes(normalizedPortal)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid login portal specified."
      });
    }

    const user = await User.findOne({
      email: email.toLowerCase().trim()
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password."
      });
    }

    if (user.accountStatus === "inactive") {
      return res.status(403).json({
        success: false,
        message: "Your account has been deactivated. Please contact administration."
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password."
      });
    }

    if (normalizedPortal === "citizen" && user.role !== "citizen") {
      return res.status(403).json({
        success: false,
        message:
          user.role === "admin"
            ? "Administrator accounts cannot sign in through Citizen Login. Please use the Admin Login page."
            : "Authority accounts cannot sign in through Citizen Login. Please use the Authority Login page."
      });
    }

    if (normalizedPortal === "admin" && user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message:
          user.role === "citizen"
            ? "Citizen accounts cannot sign in through Admin Login. Please use the Citizen Login page."
            : "Access denied. Only Platform Administrator accounts can sign in through Admin Login."
      });
    }

    if (
      normalizedPortal === "authority" &&
      !["officer", "field_officer", "senior_officer", "district_authority"].includes(
        user.role
      )
    ) {
      return res.status(403).json({
        success: false,
        message:
          user.role === "admin"
            ? "Administrator accounts must sign in through the Admin Login page."
            : "Citizen accounts must sign in through the Citizen Login page."
      });
    }

    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      message: "Login successful!",
      token,
      user: formatSafeUser(user)
    });

  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      success: false,
      message: "Server error during login."
    });
  }
};

// GET CURRENT USER
exports.getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id)
      .select("-password")
      .populate("reportsTo", "name email role department");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found."
      });
    }

    return res.status(200).json({
      success: true,
      user: {
        ...formatSafeUser(user),
        reportsToDetails: user.reportsTo && typeof user.reportsTo === "object"
          ? {
              id: user.reportsTo._id,
              name: user.reportsTo.name,
              email: user.reportsTo.email,
              role: user.reportsTo.role,
              department: user.reportsTo.department
            }
          : null
      }
    });

  } catch (error) {
    console.error("Get profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch user profile."
    });
  }
};

// UPDATE PERMITTED PROFILE FIELDS (Name & Phone only)
exports.updateProfile = async (req, res) => {
  try {
    const { name, phone } = req.body || {};

    if (typeof name !== "string" || typeof phone !== "string") {
      return res.status(400).json({
        success: false,
        message: "Name and phone number must be valid text."
      });
    }

    const cleanName = name.trim();
    const cleanPhone = phone.trim();

    if (!cleanName || !cleanPhone) {
      return res.status(400).json({
        success: false,
        message: "Name and phone number are required."
      });
    }

    if (cleanName.length > 100 || cleanPhone.length > 20) {
      return res.status(400).json({
        success: false,
        message: "Name or phone number exceeds the allowed length."
      });
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { name: cleanName, phone: cleanPhone } },
      { new: true, runValidators: true }
    ).select("-password");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found."
      });
    }

    return res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      user: formatSafeUser(user)
    });
  } catch (error) {
    console.error("Update profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update profile right now."
    });
  }
};

// CHANGE PASSWORD
exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};

    if (
      typeof currentPassword !== "string" ||
      typeof newPassword !== "string" ||
      !currentPassword ||
      !newPassword
    ) {
      return res.status(400).json({
        success: false,
        message: "Current password and new password are required."
      });
    }

    if (newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({
        success: false,
        message: "New password must be between 8 and 128 characters."
      });
    }

    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found."
      });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Current password is incorrect."
      });
    }

    user.password = await bcrypt.hash(newPassword, 12);
    await user.save();

    return res.status(200).json({
      success: true,
      message: "Password updated successfully."
    });
  } catch (error) {
    console.error("Change password error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to update password right now."
    });
  }
};

// UPDATE EMAIL NOTIFICATION PREFERENCES
exports.updateNotificationPreferences = async (req, res) => {
  try {
    const body = req.body || {};
    const updates = {};

    const allowedKeys = [
      "emailStatusUpdates",
      "emailAssignments",
      "emailEscalations",
      "emailInfoRequests",
    ];

    for (const key of allowedKeys) {
      if (body[key] !== undefined) {
        if (typeof body[key] !== "boolean") {
          return res.status(400).json({
            success: false,
            message: `${key} must be a boolean.`
          });
        }
        updates[`notificationPreferences.${key}`] = body[key];
      }
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        success: false,
        message: "Provide at least one notification preference to update."
      });
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updates },
      { new: true }
    ).select("-password");

    return res.status(200).json({
      success: true,
      message: "Notification preferences updated.",
      user: formatSafeUser(user)
    });
  } catch (error) {
    console.error("Update notification preferences error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to update notification preferences."
    });
  }
};
