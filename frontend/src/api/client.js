import axios from "axios";

const rawBase = (import.meta.env.VITE_API_BASE_URL || "").trim().replace(/\/$/, "");
export const API_BASE_URL = rawBase ? `${rawBase}/api` : "/api";

const TOKEN_STORAGE_KEY = "assetshield_jwt";

export function getStoredToken() {
    try {
        return sessionStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
        return null;
    }
}

export function setStoredToken(token) {
    try {
        if (token) {
            sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
        } else {
            sessionStorage.removeItem(TOKEN_STORAGE_KEY);
        }
    } catch {
        // Ignore storage restrictions.
    }
}

const apiClient = axios.create({
    baseURL: API_BASE_URL,
    timeout: 30000,
    headers: {
        Accept: "application/json",
    },
});

apiClient.interceptors.request.use((config) => {
    const token = getStoredToken();
    if (token && !config.headers?.Authorization) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

let unauthorizedHandler = null;
export function registerUnauthorizedHandler(handler) {
    unauthorizedHandler = handler;
}

apiClient.interceptors.response.use(
    (response) => response,
    (error) => {
        const status = error?.response?.status;
        const url = error?.config?.url || "";
        const isPublicAuthCall =
            url.includes("/auth/login") ||
            url.includes("/auth/register") ||
            url.includes("/auth/google");

        if (status === 401 && !isPublicAuthCall && unauthorizedHandler) {
            unauthorizedHandler();
        }
        return Promise.reject(error);
    }
);

// --- Verified existing backend endpoints ONLY ---

export async function getHealth() {
    const res = await apiClient.get("/health");
    return res.data;
}

export async function loginApi({ email, password }) {
    const res = await apiClient.post("/auth/login", { email, password });
    return res.data;
}

export async function googleLoginApi(credential) {
    const res = await apiClient.post(
        "/auth/google",
        { credential },
        { validateStatus: (status) => status < 600 }
    );
    return { status: res.status, body: res.data };
}

export async function registerApi({ name, email, password, walletAddress }) {
    const payload = { name, email, password };
    if (walletAddress && walletAddress.trim()) {
        payload.walletAddress = walletAddress.trim();
    }
    const res = await apiClient.post("/auth/register", payload);
    return res.data;
}

export async function listIssuersApi({ page = 1, limit = 20, status = "" } = {}) {
    const params = { page, limit };
    if (status && status !== "all") params.status = status;
    const res = await apiClient.get("/auth/issuers", { params });
    return res.data;
}

export async function approveIssuerApi(issuerId, isActive) {
    const res = await apiClient.patch(`/auth/issuers/${issuerId}/approval`, {
        isActive: Boolean(isActive),
    });
    return res.data;
}

export async function listAssetsApi({
    page = 1,
    limit = 20,
    status = "",
    search = "",
} = {}) {
    const params = { page, limit };
    if (status && status !== "all") params.status = status;
    if (search && search.trim()) params.search = search.trim();
    const res = await apiClient.get("/assets", { params });
    return res.data;
}

export async function getAssetByIdApi(assetId) {
    const res = await apiClient.get(`/assets/${encodeURIComponent(assetId)}`);
    return res.data;
}

export async function getDashboardStatsApi() {
    const res = await apiClient.get("/dashboard/stats");
    return res.data;
}

export async function listEventsApi({
    page = 1,
    limit = 20,
    eventType = "",
    assetId = "",
} = {}) {
    const params = { page, limit };
    if (eventType && eventType !== "all") params.eventType = eventType;
    if (assetId && assetId.trim()) params.assetId = assetId.trim();
    const res = await apiClient.get("/events", { params });
    return res.data;
}

export async function createAssetApi(formData, idempotencyKey) {
    const headers = {};
    if (idempotencyKey && idempotencyKey.trim()) {
        headers["Idempotency-Key"] = idempotencyKey.trim();
    }
    const res = await apiClient.post("/assets", formData, {
        headers,
        timeout: 90000,
    });
    return res.data;
}

export async function updateAssetStatusApi(assetId, newStatus) {
    const res = await apiClient.patch(`/assets/${assetId}/status`, {
        newStatus,
    });
    return res.data;
}

export async function revokeAssetApi(assetId, evidenceHash) {
    const res = await apiClient.post(`/assets/${assetId}/revoke`, {
        evidenceHash: evidenceHash.trim(),
    });
    return res.data;
}

// Public read-only verification endpoints — NEVER require JWT or PRIVATE_KEY.
// Pass validateStatus so structured 409/410/422/503 responses are readable without throwing.
export async function verifyTokenApi(tokenId) {
    const res = await apiClient.get(`/verify/${encodeURIComponent(tokenId)}`, {
        headers: { Authorization: undefined },
        validateStatus: (status) => status < 600,
    });
    return { status: res.status, body: res.data };
}

export async function verifyDocumentApi(tokenId, file) {
    const formData = new FormData();
    formData.append("file", file);
    const res = await apiClient.post(
        `/verify/${encodeURIComponent(tokenId)}/document`,
        formData,
        {
            headers: { Authorization: undefined },
            timeout: 60000,
            validateStatus: (status) => status < 600,
        }
    );
    return { status: res.status, body: res.data };
}

export default apiClient;
