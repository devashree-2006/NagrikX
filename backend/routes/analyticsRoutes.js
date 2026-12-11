const express = require("express");
const router = express.Router();

const protect = require("../middleware/authMiddleware");
const { requireRole } = require("../middleware/roleMiddleware");
const {
  getAnalyticsReports,
  getComplaintMapDistribution,
  exportAnalyticsCsv,
} = require("../controllers/analyticsController");

router.use(protect);
router.use(requireRole("admin", "district_authority", "senior_officer"));

router.get("/reports", getAnalyticsReports);
router.get("/map", getComplaintMapDistribution);
router.get("/export", exportAnalyticsCsv);

module.exports = router;
