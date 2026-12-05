const express = require("express");
const {
  register,
  login,
  selectTenant,
  me,
  logout
} = require("../controllers/auth.controller");
const authenticate = require("../middleware/authenticate");

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.post("/select-tenant", authenticate, selectTenant);
router.get("/me", authenticate, me);
router.post("/logout", authenticate, logout);

module.exports = router;
