
const express = require("express");
const authenticate = require("../middleware/authenticate");
const requireTenant = require("../middleware/requireTenant");
const { getCurrentTenant } = require("../controllers/tenant.controller");

const router = express.Router();

router.get("/current", authenticate, requireTenant(), getCurrentTenant);

module.exports = router;
