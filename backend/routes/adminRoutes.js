const express = require("express");
const router = express.Router();

const protect = require("../middleware/authMiddleware");
const { requireRole } = require("../middleware/roleMiddleware");

const {
  getAdminOverview,
  listAdminComplaints,
  getAdminComplaintDetail,
  verifyAdminComplaint,
  rejectAdminComplaint,
  assignAdminComplaint,
  updateAdminComplaintPriority,
  escalateAdminComplaint,
  recommendAdminComplaintRouting,
  listAdminAuthorities,
  listSupervisors,
  getAdminAuthorityDetail,
  updateAdminAuthority,
  toggleAdminAuthorityStatus,
  listAdminDepartments,
  createAdminDepartment,
  updateAdminDepartment,
  toggleAdminDepartmentStatus,
  listAdminAuthorityContacts,
  createAdminAuthorityContact,
  updateAdminAuthorityContact,
  toggleAdminAuthorityContactStatus,
  listAdminVouchers,
  reviewAdminVoucher,
} = require("../controllers/adminController");

router.use(protect);
router.use(requireRole("admin"));

// Overview
router.get("/overview", getAdminOverview);

// Complaint Management
router.get("/complaints", listAdminComplaints);
router.get("/complaints/:id", getAdminComplaintDetail);
router.patch("/complaints/:id/verify", verifyAdminComplaint);
router.patch("/complaints/:id/reject", rejectAdminComplaint);
router.patch("/complaints/:id/assign", assignAdminComplaint);
router.patch("/complaints/:id/priority", updateAdminComplaintPriority);
router.post("/complaints/:id/escalate", escalateAdminComplaint);
router.post("/complaints/:id/ai-recommend", recommendAdminComplaintRouting);

// Authority Management
router.get("/authorities/supervisors", listSupervisors);
router.get("/authorities", listAdminAuthorities);
router.get("/authorities/:id", getAdminAuthorityDetail);
router.patch("/authorities/:id", updateAdminAuthority);
router.patch("/authorities/:id/status", toggleAdminAuthorityStatus);

// Department Management
router.get("/departments", listAdminDepartments);
router.post("/departments", createAdminDepartment);
router.patch("/departments/:id", updateAdminDepartment);
router.patch("/departments/:id/status", toggleAdminDepartmentStatus);

// Verified Authority Contact Directory
router.get("/authority-contacts", listAdminAuthorityContacts);
router.post("/authority-contacts", createAdminAuthorityContact);
router.patch("/authority-contacts/:id", updateAdminAuthorityContact);
router.patch("/authority-contacts/:id/status", toggleAdminAuthorityContactStatus);

// Citizen Reward Voucher Approval
router.get("/vouchers", listAdminVouchers);
router.patch("/vouchers/:id/review", reviewAdminVoucher);

module.exports = router;
