import express from "express";
import {
    register,
    login,
    googleLogin,
    approveIssuer,
    listIssuers,
} from "../controllers/auth.controller.js";
import {
    authenticate,
    requireRole,
} from "../middleware/auth.middleware.js";
import { createRateLimiter } from "../middleware/rateLimit.js";

const router = express.Router();

const loginRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 15,
    message: "Too many login attempts. Please try again later.",
});

const registerRateLimiter = createRateLimiter({
    windowMs: 60 * 60 * 1000,
    max: 10,
    message: "Too many registration attempts. Please try again later.",
});

router.post("/register", registerRateLimiter, register);
router.post("/login", loginRateLimiter, login);
router.post("/google", loginRateLimiter, (req, res) => googleLogin(req, res));

router.get(
    "/issuers",
    authenticate,
    requireRole("ADMIN"),
    listIssuers
);

router.patch(
    "/issuers/:id/approval",
    authenticate,
    requireRole("ADMIN"),
    approveIssuer
);

export default router;