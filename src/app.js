import express from "express";

import "./models/asset.model.js";
import "./models/assetEvent.model.js";
import authRoutes from "./routes/auth.routes.js";
import assetRoutes from "./routes/asset.routes.js";
import verifyRoutes from "./routes/verify.routes.js";
import updateStatusRoutes from "./routes/updateStatus.routes.js";
import analyticsRoutes from "./routes/analytics.routes.js";

import errorHandler from "./middleware/errorHandler.js";

const app = express();

app.disable("x-powered-by");

app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("X-Frame-Options", "DENY");
    res.set("Referrer-Policy", "no-referrer");
    next();
});

app.use(express.json({ limit: "1mb" }));

// Health check
app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        status: "healthy",
        service: "AssetShield API",
        timestamp: new Date().toISOString()
    });
});

// API routes
app.use("/api/auth", authRoutes);
app.use("/api/assets", assetRoutes);
app.use("/api/verify", verifyRoutes);
app.use("/api/assets", updateStatusRoutes);
app.use("/api", analyticsRoutes);

// 404 handler
app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "API endpoint not found"
    });
});

// Centralized error handler
app.use(errorHandler);

export default app;