
import multer from "multer";

function sanitizeErrorText(value) {
    let text = String(value || "Unknown error");
    text = text.replace(/\b(?:https?|wss?):\/\/\S+/gi, "[REDACTED_URL]");

    const secrets = [
        process.env.SEPOLIA_RPC_URL?.trim(),
        process.env.RPC_URL?.trim(),
        process.env.PRIVATE_KEY?.trim(),
        process.env.PRIVATE_KEY?.trim()?.replace(/^0x/i, ""),
        process.env.JWT_SECRET?.trim(),
        process.env.PINATA_API_KEY?.trim(),
        process.env.PINATA_SECRET_API_KEY?.trim(),
        process.env.ADMIN_PASSWORD,
        process.env.DB_URL?.trim(),
        process.env.TEST_DB_URL?.trim(),
    ].filter((secret) => typeof secret === "string" && secret.length >= 6);

    for (const secret of secrets) {
        text = text.split(secret).join("[REDACTED]");
    }

    return text;
}

function errorHandler(error, req, res, next) {
    console.error(
        JSON.stringify({
            ts: new Date().toISOString(),
            level: "error",
            component: "api",
            method: req?.method,
            path: req?.originalUrl?.split("?")[0],
            name: error?.name || "Error",
            code: error?.code || null,
            statusCode: error?.statusCode || 500,
            message: sanitizeErrorText(error?.message),
        })
    );

    if (res.headersSent) {
        return next(error);
    }

    if (error instanceof multer.MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
            return res.status(413).json({
                success: false,
                message: "File size exceeds the 10 MB limit",
            });
        }

        return res.status(400).json({
            success: false,
            message: "Invalid file upload request",
        });
    }

    if (error.code === "UNSUPPORTED_FILE_TYPE") {
        return res.status(415).json({
            success: false,
            message: "Unsupported file type. Allowed: PDF, JPG, PNG, DOC, DOCX",
        });
    }

    if (error.type === "entity.too.large") {
        return res.status(413).json({
            success: false,
            message: "Request body is too large",
        });
    }

    if (error.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Invalid JSON request body",
        });
    }

    const statusCode = error.statusCode || 500;

    const safeMessage =
        statusCode < 500
            ? error.message
            : "Internal server error";

    return res.status(statusCode).json({
        success: false,
        message: safeMessage,
    });
}

export default errorHandler;
