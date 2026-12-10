
const express = require("express");
const authenticate = require("../middleware/authenticate");
const requireTenant = require("../middleware/requireTenant");
const requireRole = require("../middleware/requireRole");
const controller = require("../controllers/tenant.controller");

const router = express.Router();

router.post("/", authenticate, controller.createTenant);
router.get("/current", authenticate, requireTenant(), controller.getCurrentTenant);

const teamAccess = [authenticate, requireTenant(), requireRole("owner", "admin")];
router.get("/current/members", teamAccess, controller.getCurrentMembers);
router.post("/current/members", teamAccess, controller.addMember);
router.patch("/current/members/:userId/role", authenticate, requireTenant(), requireRole("owner"), controller.updateMemberRole);

module.exports = router;
