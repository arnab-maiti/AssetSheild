import express from "express";
import {
    getDashboardStats,
    listEvents,
} from "../controllers/analytics.controller.js";
import { authenticate, requireRole } from "../middleware/auth.middleware.js";

const router = express.Router();

router.get(
    "/dashboard/stats",
    authenticate,
    requireRole("ADMIN", "ISSUER"),
    getDashboardStats
);

router.get(
    "/events",
    authenticate,
    requireRole("ADMIN", "ISSUER"),
    listEvents
);

export default router;
