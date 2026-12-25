import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
} from "react";
import { getHealth } from "../api/client.js";

const SessionDataContext = createContext(null);
const ACTIVITY_KEY = "assetshield_session_activity";
const ASSETS_KEY = "assetshield_session_assets";

function readJson(key, fallback) {
    try {
        const raw = sessionStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch {
        return fallback;
    }
}

function writeJson(key, value) {
    try {
        sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Ignore storage errors.
    }
}

/**
 * Tracks live backend API health and actions performed during THIS browser session.
 * Never fabricates database records or backend analytics.
 */
export function SessionDataProvider({ children }) {
    const [health, setHealth] = useState({
        loading: true,
        online: false,
        status: "checking",
        timestamp: null,
        error: null,
    });

    const [sessionAssets, setSessionAssets] = useState(() =>
        readJson(ASSETS_KEY, [])
    );
    const [sessionActivity, setSessionActivity] = useState(() =>
        readJson(ACTIVITY_KEY, [])
    );

    const refreshHealth = useCallback(async () => {
        try {
            const data = await getHealth();
            setHealth({
                loading: false,
                online: Boolean(data?.success),
                status: data?.status || "healthy",
                timestamp: data?.timestamp || new Date().toISOString(),
                error: null,
            });
        } catch {
            setHealth({
                loading: false,
                online: false,
                status: "offline",
                timestamp: new Date().toISOString(),
                error: "Backend API unreachable",
            });
        }
    }, []);

    useEffect(() => {
        refreshHealth();
    }, [refreshHealth]);

    const recordActivity = useCallback((entry) => {
        const item = {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
            ...entry,
        };
        setSessionActivity((prev) => {
            const next = [item, ...prev].slice(0, 50);
            writeJson(ACTIVITY_KEY, next);
            return next;
        });
        return item;
    }, []);

    const upsertSessionAsset = useCallback((asset) => {
        if (!asset?.id) return;
        setSessionAssets((prev) => {
            const idx = prev.findIndex((item) => item.id === asset.id);
            const next =
                idx >= 0
                    ? prev.map((item, i) => (i === idx ? { ...item, ...asset } : item))
                    : [asset, ...prev];
            writeJson(ASSETS_KEY, next);
            return next;
        });
    }, []);

    const clearSessionRecords = useCallback(() => {
        setSessionAssets([]);
        setSessionActivity([]);
        writeJson(ASSETS_KEY, []);
        writeJson(ACTIVITY_KEY, []);
    }, []);

    const value = useMemo(
        () => ({
            health,
            refreshHealth,
            sessionAssets,
            sessionActivity,
            recordActivity,
            upsertSessionAsset,
            clearSessionRecords,
        }),
        [
            health,
            refreshHealth,
            sessionAssets,
            sessionActivity,
            recordActivity,
            upsertSessionAsset,
            clearSessionRecords,
        ]
    );

    return (
        <SessionDataContext.Provider value={value}>
            {children}
        </SessionDataContext.Provider>
    );
}

export function useSessionData() {
    const ctx = useContext(SessionDataContext);
    if (!ctx) {
        throw new Error("useSessionData must be used within SessionDataProvider");
    }
    return ctx;
}
