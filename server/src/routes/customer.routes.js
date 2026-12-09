const { Router } = require("express");
const authenticate = require("../middleware/authenticate");
const requireTenant = require("../middleware/requireTenant");
const requireRole = require("../middleware/requireRole");
const controller = require("../controllers/customer.controller");

const router = Router();
const canWrite = requireRole("owner", "admin");
router.use(authenticate, requireTenant());
router.get("/", controller.list);
router.get("/:id", controller.get);
router.post("/", canWrite, controller.create);
router.put("/:id", canWrite, controller.update);
router.delete("/:id", canWrite, controller.archive);

module.exports = router;
