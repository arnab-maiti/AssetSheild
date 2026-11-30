import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { isAddress } from "ethers";
import Authority from "../models/authority.model.js";

function getJwtSecret() {
    const secret = process.env.JWT_SECRET;

    if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
        throw new Error("JWT_SECRET must contain at least 32 bytes");
    }

    return secret;
}

async function register(req, res) {
    const { name, email, password, walletAddress } = req.body;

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
        !isAddress(walletAddress)
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid wallet address",
        });
    }

    try {
        const existingAuthority = await Authority.findOne({
            where: { email: normalizedEmail },
        });

        if (existingAuthority) {
            return res.status(409).json({
                success: false,
                message: "An account with this email already exists",
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        const authority = await Authority.create({
            name: name.trim(),
            email: normalizedEmail,
            password_hash: passwordHash,
            wallet_address: walletAddress || null,
            role: "ISSUER",
            is_active: false,
        });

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
    const { email, password } = req.body;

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

    const token = jwt.sign(
        { sub: authority.id },
        getJwtSecret(),
        { expiresIn: process.env.JWT_EXPIRES_IN || "1d" }
    );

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
    const { isActive } = req.body;

    if (typeof isActive !== "boolean") {
        return res.status(400).json({
            success: false,
            message: "isActive must be a boolean",
        });
    }

    const authority = await Authority.findByPk(id);

    if (!authority || authority.role !== "ISSUER") {
        return res.status(404).json({
            success: false,
            message: "Issuer account not found",
        });
    }

    authority.is_active = isActive;
    await authority.save();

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

export { register, login, approveIssuer };