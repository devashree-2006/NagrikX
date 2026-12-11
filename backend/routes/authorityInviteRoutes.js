const express = require("express");
const router = express.Router();

const {
  createAuthorityInvite
} = require("../controllers/authorityInviteController");

const authMiddleware = require("../middleware/authMiddleware");

const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Only administrators can invite authorities."
    });
  }

  next();
};

router.post(
  "/",
  authMiddleware,
  requireAdmin,
  createAuthorityInvite
);

module.exports = router;