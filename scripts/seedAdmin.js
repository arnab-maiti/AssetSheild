import "dotenv/config";
import bcrypt from "bcryptjs";
import sequelize from "../src/config/db.js";
import Authority from "../src/models/authority.model.js";

async function seedAdmin() {
    const name = process.env.ADMIN_NAME?.trim();
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;

    if (!name || !email || !password) {
        throw new Error(
            "ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD are required"
        );
    }

    if (password.length < 12 || password.length > 72) {
        throw new Error("Admin password must be between 12 and 72 characters");
    }

    await sequelize.authenticate();

    const existingAdmin = await Authority.findOne({
        where: { email },
    });

    if (existingAdmin) {
        if (existingAdmin.role !== "ADMIN") {
            throw new Error(
                "An existing non-ADMIN account already uses ADMIN_EMAIL. Refusing to escalate role automatically."
            );
        }

        console.log(
            "Admin account already exists; existing credentials were preserved:",
            existingAdmin.email
        );
        return;
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const admin = await Authority.create({
        name,
        email,
        password_hash: passwordHash,
        role: "ADMIN",
        is_active: true,
    });

    console.log("Admin account created:", admin.email);
}

try {
    await seedAdmin();
} catch (error) {
    console.error("Admin bootstrap failed:", error.message);
    process.exitCode = 1;
} finally {
    await sequelize.close();
}