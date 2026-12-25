import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";
import {
    getStoredToken,
    googleLoginApi,
    loginApi,
    registerApi,
    registerUnauthorizedHandler,
    setStoredToken,
} from "../api/client.js";

const AuthContext = createContext(null);
const USER_STORAGE_KEY = "assetshield_user";

function readStoredUser() {
    try {
        const raw = sessionStorage.getItem(USER_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed?.id && parsed?.role ? parsed : null;
    } catch {
        return null;
    }
}

function writeStoredUser(user) {
    try {
        if (user) {
            sessionStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
        } else {
            sessionStorage.removeItem(USER_STORAGE_KEY);
        }
    } catch {
        // Ignore storage errors.
    }
}

function isTokenExpired(token) {
    try {
        const parts = token.split(".");
        if (parts.length !== 3) return true;
        const payload = JSON.parse(
            atob(parts[1].replace(/-/g, "+").replace(/_/g, "/"))
        );
        if (typeof payload.exp !== "number") return false;
        return payload.exp * 1000 <= Date.now();
    } catch {
        return true;
    }
}

export function AuthProvider({ children }) {
    const [token, setToken] = useState(() => {
        const existing = getStoredToken();
        if (!existing || isTokenExpired(existing)) {
            setStoredToken(null);
            writeStoredUser(null);
            return null;
        }
        return existing;
    });

    const [user, setUser] = useState(() => {
        const existing = getStoredToken();
        if (!existing || isTokenExpired(existing)) return null;
        return readStoredUser();
    });

    const logout = useCallback(() => {
        setStoredToken(null);
        writeStoredUser(null);
        setToken(null);
        setUser(null);
    }, []);

    useEffect(() => {
        registerUnauthorizedHandler(logout);
        return () => registerUnauthorizedHandler(null);
    }, [logout]);

    const login = useCallback(async ({ email, password }) => {
        const response = await loginApi({ email, password });
        const nextToken = response?.data?.token;
        const nextUser = response?.data?.user;

        if (!nextToken || !nextUser) {
            throw new Error("Invalid authentication response from server");
        }

        // Security: never store passwords — only the short-lived JWT and non-sensitive user profile in sessionStorage.
        setStoredToken(nextToken);
        writeStoredUser(nextUser);
        setToken(nextToken);
        setUser(nextUser);
        return nextUser;
    }, []);

    const loginWithGoogle = useCallback(async (credential) => {
        const result = await googleLoginApi(credential);
        const { status, body } = result;

        if (status === 200 && body?.data?.token && body?.data?.user) {
            setStoredToken(body.data.token);
            writeStoredUser(body.data.user);
            setToken(body.data.token);
            setUser(body.data.user);
            return { authenticated: true, user: body.data.user, body };
        }

        return { authenticated: false, status, body };
    }, []);

    const register = useCallback(async (payload) => {
        return registerApi(payload);
    }, []);

    const value = useMemo(
        () => ({
            token,
            user,
            isAuthenticated: Boolean(token && user),
            isAdmin: user?.role === "ADMIN",
            isIssuer: user?.role === "ISSUER",
            login,
            loginWithGoogle,
            register,
            logout,
        }),
        [token, user, login, loginWithGoogle, register, logout]
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx) {
        throw new Error("useAuth must be used within AuthProvider");
    }
    return ctx;
}
