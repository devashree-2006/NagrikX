const express = require("express");
const router = express.Router();

const {
  register,
  login,
  getMe,
  updateProfile,
  changePassword,
  updateNotificationPreferences
} = require("../controllers/authController");

const protect = require("../middleware/authMiddleware");

// Citizen registration
router.post("/register", register);

// Login (all roles)
router.post("/login", login);

// Get logged-in user profile
router.get("/me", protect, getMe);

// Update permitted profile fields
router.put("/profile", protect, updateProfile);

// Change password
router.put("/change-password", protect, changePassword);

// Update optional email notification preferences
router.put("/notification-preferences", protect, updateNotificationPreferences);

module.exports = router;
