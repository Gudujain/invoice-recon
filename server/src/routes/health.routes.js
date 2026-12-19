const express = require("express");
const getHealth = require("../controllers/health.controller");
const { queueAvailable } = require("../config/jobQueue");

const router = express.Router();

router.get("/", getHealth);
router.get("/queue", async (req, res) => {
  if (req.app.locals.demoMode) return res.status(404).json({ available: false });
  const available = await queueAvailable();
  res.status(available ? 200 : 503).set("Cache-Control", "no-store").json({ available });
});

module.exports = router;
