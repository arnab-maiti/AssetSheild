import { OAuth2Client } from "google-auth-library";

const ALLOWED_ISSUERS = new Set([
    "accounts.google.com",
    "https://accounts.google.com",
]);

let cachedClient = null;
let cachedClientId = null;

export class GoogleAuthError extends Error {
    constructor(code, message, statusCode = 401) {
        super(message);
        this.name = "GoogleAuthError";
        this.code = code;
        this.statusCode = statusCode;
    }
}

export function getGoogleClientId() {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!clientId) {
        throw new GoogleAuthError(
            "GOOGLE_AUTH_NOT_CONFIGURED",
            "Google Sign-In is not configured on this server",
            503
        );
    }
    return clientId;
}

function getOAuthClient(clientId) {
    if (!cachedClient || cachedClientId !== clientId) {
        cachedClient = new OAuth2Client(clientId);
        cachedClientId = clientId;
    }
    return cachedClient;
}

export async function verifyGoogleIdToken(idToken, deps = {}) {
    if (typeof idToken !== "string" || !idToken.trim()) {
        throw new GoogleAuthError(
            "INVALID_GOOGLE_TOKEN",
            "Google credential token is required",
            400
        );
    }

    const clientId = deps.clientId ?? getGoogleClientId();
    const verifyFn =
        deps.verifyIdToken ??
        (async ({ token, audience }) => {
            const client = getOAuthClient(audience);
            const ticket = await client.verifyIdToken({
                idToken: token,
                audience,
            });
            return ticket.getPayload();
        });

    let payload;
    try {
        payload = await verifyFn({
            token: idToken.trim(),
            audience: clientId,
        });
    } catch {
        throw new GoogleAuthError(
            "INVALID_GOOGLE_TOKEN",
            "Invalid or expired Google identity token",
            401
        );
    }

    if (!payload || typeof payload !== "object") {
        throw new GoogleAuthError(
            "INVALID_GOOGLE_TOKEN",
            "Google identity token payload is invalid",
            401
        );
    }

    if (!ALLOWED_ISSUERS.has(payload.iss)) {
        throw new GoogleAuthError(
            "INVALID_GOOGLE_ISSUER",
            "Google identity token issuer is not trusted",
            401
        );
    }

    if (payload.aud !== clientId) {
        throw new GoogleAuthError(
            "INVALID_GOOGLE_AUDIENCE",
            "Google identity token audience mismatch",
            401
        );
    }

    const nowSec = Math.floor((deps.now ? deps.now() : Date.now()) / 1000);
    if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
        throw new GoogleAuthError(
            "EXPIRED_GOOGLE_TOKEN",
            "Google identity token has expired",
            401
        );
    }

    if (typeof payload.sub !== "string" || !payload.sub.trim()) {
        throw new GoogleAuthError(
            "INVALID_GOOGLE_SUBJECT",
            "Google identity token is missing a valid subject identifier",
            401
        );
    }

    if (payload.email_verified !== true) {
        throw new GoogleAuthError(
            "EMAIL_NOT_VERIFIED",
            "Your Google account email must be verified before signing in",
            403
        );
    }

    if (typeof payload.email !== "string" || !payload.email.trim()) {
        throw new GoogleAuthError(
            "INVALID_GOOGLE_EMAIL",
            "Google account email is missing",
            401
        );
    }

    return {
        sub: payload.sub.trim(),
        email: payload.email.trim().toLowerCase(),
        name:
            typeof payload.name === "string" && payload.name.trim()
                ? payload.name.trim()
                : payload.email.trim().split("@")[0],
        emailVerified: true,
    };
}
