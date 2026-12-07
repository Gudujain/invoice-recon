
const express = require("express");
const authenticate = require("../middleware/authenticate");
const requireTenant = require("../middleware/requireTenant");
const requireRole = require("../middleware/requireRole");
const { getCurrentTenant, getCurrentMembers } = require("../controllers/tenant.controller");

const router = express.Router();

router.get("/current", authenticate, requireTenant(), getCurrentTenant);
router.get("/current/members", authenticate, requireTenant(), requireRole("owner", "admin"), getCurrentMembers);

module.exports = router;
