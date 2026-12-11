const express = require("express");
const router = express.Router();

const {
  acceptAuthorityInvite
} = require("../controllers/authorityRegistrationController");

router.post("/accept", acceptAuthorityInvite);

module.exports = router;