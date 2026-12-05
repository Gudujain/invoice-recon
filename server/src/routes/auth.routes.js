const express = require("express");
const { register, login, me, logout, listTenants, selectTenant } = require("../controllers/auth.controller");
const authenticate = require("../middleware/authenticate");

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.get("/me", authenticate, me);
router.get("/tenants", authenticate, listTenants);
router.post("/select-tenant", authenticate, selectTenant);
router.post("/logout", authenticate, logout);

module.exports = router;
