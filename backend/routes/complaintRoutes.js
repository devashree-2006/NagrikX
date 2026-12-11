const express = require("express");
const router = express.Router();

const {
  createComplaint,
  getCitizenOverview,
  getMyComplaints,
  getComplaintById,
  getComplaintEvidence,
  respondToInfoRequest,
  submitCitizenFeedback,
  reopenComplaint,
  trackPublicComplaint,
  analyzeComplaintDraft,
  getActiveDepartmentsForCitizen,
  reverseGeocodeCoordinates,
} = require("../controllers/complaintController");

const protect = require("../middleware/authMiddleware");
const { requireRole } = require("../middleware/roleMiddleware");
const { handleEvidenceUpload } = require("../middleware/uploadMiddleware");

// Public sanitized complaint tracking (no login required, no PII exposed)
router.get("/track/:complaintId", trackPublicComplaint);

// All routes below require authentication
router.use(protect);

// Protected evidence access (enforces complaint scope across citizen owner & authorized officers/admin)
router.get("/:id/evidence/:filename", getComplaintEvidence);

// Active civic departments lookup for filing & triage
router.get("/departments/active", getActiveDepartmentsForCitizen);

// Reverse geocode GPS/map pin coordinates to a readable street address & locality
router.get("/geocode/reverse", reverseGeocodeCoordinates);

// AI complaint analysis & duplicate check (available to citizens and review roles)
router.post(
  "/ai/analyze",
  requireRole("citizen", "admin", "senior_officer", "district_authority"),
  analyzeComplaintDraft
);

// Citizen-scoped complaint routes
router.use(requireRole("citizen"));

// GET /api/complaints/overview
router.get("/overview", getCitizenOverview);

// POST /api/complaints (supports JSON or multipart/form-data with evidence files)
router.post("/", handleEvidenceUpload, createComplaint);

// GET /api/complaints/my
router.get("/my", getMyComplaints);

// GET /api/complaints/:id
router.get("/:id", getComplaintById);

// POST /api/complaints/:id/respond-info
router.post("/:id/respond-info", respondToInfoRequest);

// POST /api/complaints/:id/feedback
router.post("/:id/feedback", submitCitizenFeedback);

// POST /api/complaints/:id/reopen
router.post("/:id/reopen", reopenComplaint);

module.exports = router;
