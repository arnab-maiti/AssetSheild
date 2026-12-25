import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { ZeroAddress, isAddress } from "ethers";
import Authority from "../models/authority.model.js";
import {
    GoogleAuthError,
    verifyGoogleIdToken,
} from "../services/googleAuth.service.js";

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LOCAL_AUTH_ATTRIBUTES = [
    "id",
    "name",
    "email",
    "password_hash",
    "wallet_address",
    "role",
    "is_active",
    "created_at",
];

const PUBLIC_ISSUER_ATTRIBUTES = [
    "id",
    "name",
    "email",
    "wallet_address",
    "role",
    "is_active",
    "created_at",
];

function issueJwt(authorityId) {
    return jwt.sign(
        { sub: authorityId },
        getJwtSecret(),
        {
            algorithm: "HS256",
            expiresIn: process.env.JWT_EXPIRES_IN || "1d",
        }
    );
}

function getJwtSecret() {
    const secret = process.env.JWT_SECRET;

    if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
        throw new Error("JWT_SECRET must contain at least 32 bytes");
    }

    return secret;
}

async function register(req, res) {
    const { name, email, password, walletAddress } = req.body ?? {};

    if (
        typeof name !== "string" ||
        !name.trim() ||
        typeof email !== "string" ||
        !email.trim() ||
        typeof password !== "string"
    ) {
        return res.status(400).json({
            success: false,
            message: "Name, email and password are required",
        });
    }

    const normalizedEmail = email.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return res.status(400).json({
            success: false,
            message: "A valid email address is required",
        });
    }

    if (password.length < 8 || password.length > 72) {
        return res.status(400).json({
            success: false,
            message: "Password must be between 8 and 72 characters",
        });
    }

    if (
        walletAddress !== undefined &&
        walletAddress !== null &&
        walletAddress !== "" &&
        (typeof walletAddress !== "string" ||
            !isAddress(walletAddress) ||
            walletAddress === ZeroAddress)
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid wallet address",
        });
    }

    try {
        const existingAuthority = await Authority.findOne({
            where: { email: normalizedEmail },
            attributes: ["id"],
        });

        if (existingAuthority) {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists",
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        const authority = await Authority.create(
            {
                name: name.trim(),
                email: normalizedEmail,
                password_hash: passwordHash,
                wallet_address: walletAddress || null,
                role: "ISSUER",
                is_active: false,
            },
            {
                fields: [
                    "id",
                    "name",
                    "email",
                    "password_hash",
                    "wallet_address",
                    "role",
                    "is_active",
                    "created_at",
                ],
            }
        );

        return res.status(201).json({
            success: true,
            message: "Registration successful. Wait for admin approval before logging in.",
            data: {
                id: authority.id,
                name: authority.name,
                email: authority.email,
                role: authority.role,
                is_active: authority.is_active,
            },
        });
    } catch (error) {
        if (error.name === "SequelizeUniqueConstraintError") {
            return res.status(409).json({
                success: false,
                message: "An account with this email or wallet already exists",
            });
        }

        throw error;
    }
}

async function login(req, res) {
    const { email, password } = req.body ?? {};

    if (
        typeof email !== "string" ||
        typeof password !== "string" ||
        !email.trim() ||
        !password
    ) {
        return res.status(400).json({
            success: false,
            message: "Email and password are required",
        });
    }

    const authority = await Authority.findOne({
        where: { email: email.trim().toLowerCase() },
        attributes: LOCAL_AUTH_ATTRIBUTES,
    });

    if (!authority?.password_hash) {
        return res.status(401).json({
            success: false,
            message: "Invalid email or password",
        });
    }

    const passwordMatches = await bcrypt.compare(
        password,
        authority.password_hash
    );

    if (!passwordMatches) {
        return res.status(401).json({
            success: false,
            message: "Invalid email or password",
        });
    }

    if (!authority.is_active) {
        return res.status(403).json({
            success: false,
            message: "Your account is awaiting admin approval",
        });
    }

    const token = issueJwt(authority.id);

    return res.status(200).json({
        success: true,
        message: "Login successful",
        data: {
            token,
            user: {
                id: authority.id,
                name: authority.name,
                email: authority.email,
                role: authority.role,
            },
        },
    });
}

async function approveIssuer(req, res) {
    const { id } = req.params;
    const { isActive } = req.body ?? {};

    if (typeof id !== "string" || !UUID_REGEX.test(id.trim())) {
        return res.status(400).json({
            success: false,
            message: "Valid issuer ID is required",
        });
    }

    if (typeof isActive !== "boolean") {
        return res.status(400).json({
            success: false,
            message: "isActive must be a boolean",
        });
    }

    const authority = await Authority.findByPk(id, {
        attributes: LOCAL_AUTH_ATTRIBUTES,
    });

    if (!authority || authority.role !== "ISSUER") {
        return res.status(404).json({
            success: false,
            message: "Issuer account not found",
        });
    }

    authority.is_active = isActive;
    await authority.save({ fields: ["is_active"] });

    return res.status(200).json({
        success: true,
        message: isActive
            ? "Issuer approved successfully"
            : "Issuer access revoked successfully",
        data: {
            id: authority.id,
            email: authority.email,
            is_active: authority.is_active,
        },
    });
}

async function googleLogin(req, res, deps = {}) {
    const { credential } = req.body ?? {};
    const verifyTokenFn = deps.verifyGoogleIdToken ?? verifyGoogleIdToken;
    const AuthorityModel = deps.Authority ?? Authority;

    let identity;
    try {
        identity = await verifyTokenFn(credential);
    } catch (error) {
        if (error instanceof GoogleAuthError) {
            return res.status(error.statusCode).json({
                success: false,
                code: error.code,
                message: error.message,
            });
        }
        throw error;
    }

    let existingBySub;
    try {
        existingBySub = await AuthorityModel.findOne({
            where: { google_sub: identity.sub },
            attributes: [
                "id",
                "name",
                "email",
                "role",
                "is_active",
                "google_sub",
                "auth_provider",
            ],
        });
    } catch (error) {
        if (
            error?.parent?.code === "42703" ||
            error?.original?.code === "42703"
        ) {
            return res.status(503).json({
                success: false,
                code: "GOOGLE_SCHEMA_MIGRATION_REQUIRED",
                message:
                    "Google Sign-In database migration (005_google_auth.sql) has not been applied yet",
            });
        }
        throw error;
    }

    if (existingBySub) {
        if (!existingBySub.is_active) {
            return res.status(403).json({
                success: false,
                code: "ACCOUNT_PENDING_APPROVAL",
                message: "Your Google Issuer account is awaiting admin approval",
            });
        }

        const token = issueJwt(existingBySub.id);
        return res.status(200).json({
            success: true,
            message: "Google Sign-In successful",
            data: {
                token,
                user: {
                    id: existingBySub.id,
                    name: existingBySub.name,
                    email: existingBySub.email,
                    role: existingBySub.role,
                },
            },
        });
    }

    // Safe account-linking policy: NEVER silently link an existing local/password
    // account solely because its email matches a Google identity.
    const existingByEmail = await AuthorityModel.findOne({
        where: { email: identity.email },
        attributes: ["id", "auth_provider"],
    });

    if (existingByEmail) {
        return res.status(409).json({
            success: false,
            code: "ACCOUNT_LINK_REQUIRED",
            message:
                "An account with this email already exists. Sign in with your existing password instead of automatic Google linking.",
        });
    }

    // New Google users never get ADMIN privileges or automatic approval.
    let created;
    try {
        created = await AuthorityModel.create({
            name: identity.name,
            email: identity.email,
            password_hash: null,
            google_sub: identity.sub,
            auth_provider: "google",
            role: "ISSUER",
            is_active: false,
        });
    } catch (error) {
        if (
            error?.name === "SequelizeUniqueConstraintError" ||
            error?.original?.code === "23505"
        ) {
            return res.status(409).json({
                success: false,
                code: "ACCOUNT_ALREADY_EXISTS",
                message: "An account with this Google identity or email already exists",
            });
        }
        throw error;
    }

    return res.status(202).json({
        success: true,
        code: "ACCOUNT_PENDING_APPROVAL",
        message:
            "Google account registered with role ISSUER. Wait for admin approval before signing in.",
        data: {
            id: created.id,
            name: created.name,
            email: created.email,
            role: created.role,
            is_active: created.is_active,
        },
    });
}

async function listIssuers(req, res) {
    const rawPage = req.query?.page === undefined ? 1 : Number(req.query.page);
    const rawLimit = req.query?.limit === undefined ? 20 : Number(req.query.limit);

    if (!Number.isInteger(rawPage) || rawPage < 1 || rawPage > 10000) {
        return res.status(400).json({
            success: false,
            message: "Query parameter 'page' must be a positive integer",
        });
    }
    if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 100) {
        return res.status(400).json({
            success: false,
            message: "Query parameter 'limit' must be an integer between 1 and 100",
        });
    }

    const where = { role: "ISSUER" };
    const statusFilter =
        typeof req.query?.status === "string" ? req.query.status.trim() : "";
    if (statusFilter === "active") {
        where.is_active = true;
    } else if (statusFilter === "pending") {
        where.is_active = false;
    }

    const result = await Authority.findAndCountAll({
        where,
        attributes: PUBLIC_ISSUER_ATTRIBUTES,
        order: [["created_at", "DESC"]],
        limit: rawLimit,
        offset: (rawPage - 1) * rawLimit,
    });

    const total = Number(result.count) || 0;

    return res.status(200).json({
        success: true,
        data: {
            items: result.rows,
            pagination: {
                page: rawPage,
                limit: rawLimit,
                total,
                totalPages: Math.max(1, Math.ceil(total / rawLimit)),
            },
        },
    });
}

export { register, login, googleLogin, approveIssuer, listIssuers };