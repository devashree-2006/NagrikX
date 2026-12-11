const express = require("express");
const router = express.Router();

const protect = require("../middleware/authMiddleware");
const { requireRole } = require("../middleware/roleMiddleware");

const {
  getFieldOverview,
  getFieldComplaints,
  getFieldComplaintDetail,
  acceptFieldComplaint,
  addFieldProgress,
  requestAdditionalInfo,
  submitFieldResolution,
  escalateFieldComplaint,
  getSeniorOverview,
  getSeniorComplaints,
  getSeniorComplaintDetail,
  getSeniorOfficers,
  assignSeniorComplaint,
  reviewSeniorResolution,
  escalateSeniorComplaint,
  getSeniorReport,
  getDistrictOverview,
  getDistrictComplaints,
  getDistrictComplaintDetail,
  getDistrictOfficers,
  updateDistrictComplaintPriority,
  reassignDistrictComplaint,
  districtComplaintAction,
  getDistrictAnalytics,
} = require("../controllers/authorityDashboardController");

router.use(protect);

// Field Officer routes (supports legacy "officer" mapped to field_officer)
router.get(
  "/field/overview",
  requireRole("field_officer"),
  getFieldOverview
);
router.get(
  "/field/complaints",
  requireRole("field_officer"),
  getFieldComplaints
);
router.get(
  "/field/complaints/:id",
  requireRole("field_officer"),
  getFieldComplaintDetail
);
router.patch(
  "/field/complaints/:id/accept",
  requireRole("field_officer"),
  acceptFieldComplaint
);
router.patch(
  "/field/complaints/:id/progress",
  requireRole("field_officer"),
  addFieldProgress
);
router.post(
  "/field/complaints/:id/request-info",
  requireRole("field_officer"),
  requestAdditionalInfo
);
router.post(
  "/field/complaints/:id/submit-resolution",
  requireRole("field_officer"),
  submitFieldResolution
);
router.post(
  "/field/complaints/:id/escalate",
  requireRole("field_officer"),
  escalateFieldComplaint
);

// Senior Officer routes
router.get(
  "/senior/overview",
  requireRole("senior_officer"),
  getSeniorOverview
);
router.get(
  "/senior/complaints",
  requireRole("senior_officer"),
  getSeniorComplaints
);
router.get(
  "/senior/complaints/:id",
  requireRole("senior_officer"),
  getSeniorComplaintDetail
);
router.get(
  "/senior/officers",
  requireRole("senior_officer"),
  getSeniorOfficers
);
router.patch(
  "/senior/complaints/:id/assign",
  requireRole("senior_officer"),
  assignSeniorComplaint
);
router.post(
  "/senior/complaints/:id/review-resolution",
  requireRole("senior_officer"),
  reviewSeniorResolution
);
router.post(
  "/senior/complaints/:id/escalate",
  requireRole("senior_officer"),
  escalateSeniorComplaint
);
router.get(
  "/senior/report",
  requireRole("senior_officer"),
  getSeniorReport
);

// District Authority routes
router.get(
  "/district/overview",
  requireRole("district_authority"),
  getDistrictOverview
);
router.get(
  "/district/complaints",
  requireRole("district_authority"),
  getDistrictComplaints
);
router.get(
  "/district/complaints/:id",
  requireRole("district_authority"),
  getDistrictComplaintDetail
);
router.get(
  "/district/officers",
  requireRole("district_authority"),
  getDistrictOfficers
);
router.patch(
  "/district/complaints/:id/priority",
  requireRole("district_authority"),
  updateDistrictComplaintPriority
);
router.patch(
  "/district/complaints/:id/reassign",
  requireRole("district_authority"),
  reassignDistrictComplaint
);
router.post(
  "/district/complaints/:id/action",
  requireRole("district_authority"),
  districtComplaintAction
);
router.get(
  "/district/analytics",
  requireRole("district_authority"),
  getDistrictAnalytics
);

module.exports = router;
