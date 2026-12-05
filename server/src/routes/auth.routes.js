
const express = require("express");
const {
  register,
  login,
  listTenants,
  selectTenant,
  me,
  logout
} = require("../controllers/auth.controller");
const authenticate = require("../middleware/authenticate");

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.get("/tenants", authenticate, listTenants);
router.post("/select-tenant", authenticate, selectTenant);
router.get("/me", authenticate, me);
router.post("/logout", authenticate, logout);

module.exports = router;
