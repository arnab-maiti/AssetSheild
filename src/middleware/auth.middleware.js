import jwt from "jsonwebtoken";
import Authority from "../models/authority.model.js";

function getJwtSecret() {
    const secret = process.env.JWT_SECRET;

    if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
        throw new Error("JWT_SECRET must contain at least 32 bytes");
    }

    return secret;
}

async function authenticate(req, res, next) {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader?.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "Authentication token is required",
            });
        }

        const token = authHeader.slice(7);
        const decoded = jwt.verify(token, getJwtSecret(), {
            algorithms: ["HS256"],
        });

        if (!decoded?.sub || typeof decoded.sub !== "string") {
            return res.status(401).json({
                success: false,
                message: "Invalid authentication token",
            });
        }

        const authority = await Authority.findByPk(decoded.sub, {
            attributes: [
                "id",
                "name",
                "email",
                "role",
                "wallet_address",
                "is_active",
            ],
        });

        if (!authority || !authority.is_active) {
            return res.status(403).json({
                success: false,
                message: "Account is inactive or not approved",
            });
        }

        req.user = {
            id: authority.id,
            name: authority.name,
            email: authority.email,
            role: authority.role,
            wallet_address: authority.wallet_address,
        };

        next();
    } catch (error) {
        if (
            error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError" ||
            error.name === "NotBeforeError"
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired authentication token",
            });
        }

        next(error);
    }
}

function requireRole(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "You do not have permission to perform this action",
            });
        }

        next();
    };
}

export { authenticate, requireRole };