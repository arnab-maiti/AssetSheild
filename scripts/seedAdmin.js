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

    const passwordHash = await bcrypt.hash(password, 12);

    let admin = await Authority.findOne({
        where: { email },
    });

    if (admin) {
        admin.name = name;
        admin.password_hash = passwordHash;
        admin.role = "ADMIN";
        admin.is_active = true;
    } else {
        admin = await Authority.create({
            name,
            email,
            password_hash: passwordHash,
            role: "ADMIN",
            is_active: true,
        });
    }

    await admin.save();

    console.log("Admin account is ready:", admin.email);
}

try {
    await seedAdmin();
} catch (error) {
    console.error("Admin bootstrap failed:", error.message);
    process.exitCode = 1;
} finally {
    await sequelize.close();
}