
const express = require("express");
const router = express.Router();

const {
  createComplaint,
  getMyComplaints,
  getComplaintById,
} = require("../controllers/complaintController");

const protect = require("../middleware/authMiddleware");

// All routes require authentication
router.use(protect);

// POST /api/complaints
router.post("/", createComplaint);

// GET /api/complaints/my
router.get("/my", getMyComplaints);

// GET /api/complaints/:id
router.get("/:id", getComplaintById);

module.exports = router;
