const express = require("express");
const router = express.Router();

const {
  createAuthorityInvite,
  listAuthorityInvites,
  revokeAuthorityInvite,
  resendAuthorityInvite
} = require("../controllers/authorityInviteController");

const authMiddleware = require("../middleware/authMiddleware");
const { requireRole } = require("../middleware/roleMiddleware");

router.use(authMiddleware);
router.use(requireRole("admin"));

router.get("/", listAuthorityInvites);
router.post("/", createAuthorityInvite);
router.post("/:id/resend", resendAuthorityInvite);
router.delete("/:id", revokeAuthorityInvite);

module.exports = router;
