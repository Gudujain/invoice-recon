const { Router, raw } = require("express");
const authenticate = require("../middleware/authenticate");
const requireTenant = require("../middleware/requireTenant");
const requireRole = require("../middleware/requireRole");
const { MAX_CSV_BYTES } = require("../utils/bankCsv");
const controller = require("../controllers/transaction.controller");
const demoWorkload = require("../middleware/demoWorkload");

const router = Router();
const csv = raw({ type: "text/csv", limit: MAX_CSV_BYTES, inflate: false });
const demoCsv = raw({ type: "text/csv", limit: 64 * 1024, inflate: false });
const parseCsv = (req, res, next) => (req.app.locals.demoMode ? demoCsv : csv)(req, res, next);
const canImport = requireRole("owner", "admin");

router.use(authenticate, requireTenant());
router.post("/import/preview", canImport, parseCsv, demoWorkload(controller.preview));
router.post("/import", canImport, parseCsv, demoWorkload(controller.confirm));
router.get("/", controller.list);
router.get("/:id", controller.get);

module.exports = router;
