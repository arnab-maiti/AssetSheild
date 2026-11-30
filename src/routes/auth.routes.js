import express from "express";
import {
    register,
    login,
    approveIssuer,
} from "../controllers/auth.controller.js";
import {
    authenticate,
    requireRole,
} from "../middleware/auth.middleware.js";

const router = express.Router();

router.post("/register", register);
router.post("/login", login);

router.patch(
    "/issuers/:id/approval",
    authenticate,
    requireRole("ADMIN"),
    approveIssuer
);

export default router;