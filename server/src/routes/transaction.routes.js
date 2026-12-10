const { Router, raw } = require("express");
const authenticate = require("../middleware/authenticate");
const requireTenant = require("../middleware/requireTenant");
const requireRole = require("../middleware/requireRole");
const { MAX_CSV_BYTES } = require("../utils/bankCsv");
const controller = require("../controllers/transaction.controller");

const router = Router();
const csv = raw({ type: "text/csv", limit: MAX_CSV_BYTES, inflate: false });
const canImport = requireRole("owner", "admin");

router.use(authenticate, requireTenant());
router.post("/import/preview", canImport, csv, controller.preview);
router.post("/import", canImport, csv, controller.confirm);
router.get("/", controller.list);
router.get("/:id", controller.get);

module.exports = router;
