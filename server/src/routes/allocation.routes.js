const { Router } = require("express");
const authenticate = require("../middleware/authenticate");
const requireTenant = require("../middleware/requireTenant");
const requireRole = require("../middleware/requireRole");
const controller = require("../controllers/allocation.controller");

const router = Router();
const canWrite = requireRole("owner", "admin");
router.use(authenticate, requireTenant());
router.get("/", controller.list);
router.post("/", canWrite, controller.create);
router.post("/:id/reverse", canWrite, controller.reverse);

module.exports = router;
