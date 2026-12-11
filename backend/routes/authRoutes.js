
const express = require("express");
const router = express.Router();

const {
  register,
  login,
  getMe
} = require("../controllers/authController");

const protect = require("../middleware/authMiddleware");

// Citizen registration
router.post("/register", register);

// Citizen login
router.post("/login", login);

// Get logged-in citizen profile
router.get("/me", protect, getMe);

module.exports = router;
