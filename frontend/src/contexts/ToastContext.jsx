import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from "lucide-react";

const ToastContext = createContext(null);

const TOAST_STYLES = {
    success: {
        icon: CheckCircle2,
        ring: "border-emerald-400/35 bg-emerald-950/75 text-emerald-100",
        iconColor: "text-emerald-400",
    },
    error: {
        icon: XCircle,
        ring: "border-rose-400/35 bg-rose-950/75 text-rose-100",
        iconColor: "text-rose-400",
    },
    warning: {
        icon: AlertTriangle,
        ring: "border-amber-400/35 bg-amber-950/75 text-amber-100",
        iconColor: "text-amber-400",
    },
    info: {
        icon: Info,
        ring: "border-violet-400/35 bg-violet-950/75 text-violet-100",
        iconColor: "text-violet-300",
    },
};

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);

    const dismiss = useCallback((id) => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
    }, []);

    const notify = useCallback(
        ({ type = "info", title, message, duration = 4500 }) => {
            const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
            if (duration > 0) {
                setTimeout(() => dismiss(id), duration);
            }
            return id;
        },
        [dismiss]
    );

    const value = useMemo(() => ({ notify, dismiss }), [notify, dismiss]);

    return (
        <ToastContext.Provider value={value}>
            {children}
            <div
                aria-live="polite"
                className="fixed bottom-5 right-5 z-[120] flex w-[min(92vw,380px)] flex-col gap-2.5 pointer-events-none"
            >
                <AnimatePresence>
                    {toasts.map((toast) => {
                        const style = TOAST_STYLES[toast.type] || TOAST_STYLES.info;
                        const Icon = style.icon;
                        return (
                            <motion.div
                                key={toast.id}
                                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: 12, scale: 0.95 }}
                                transition={{ duration: 0.22 }}
                                className={`pointer-events-auto flex items-start gap-3 rounded-2xl border px-4 py-3 backdrop-blur-xl shadow-2xl ${style.ring}`}
                            >
                                <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconColor}`} />
                                <div className="min-w-0 flex-1">
                                    {toast.title && (
                                        <p className="text-sm font-semibold text-white">
                                            {toast.title}
                                        </p>
                                    )}
                                    {toast.message && (
                                        <p className="mt-0.5 text-xs leading-relaxed text-white/80">
                                            {toast.message}
                                        </p>
                                    )}
                                </div>
                                <button
                                    type="button"
                                    onClick={() => dismiss(toast.id)}
                                    aria-label="Dismiss notification"
                                    className="rounded-lg p-1 text-white/50 transition hover:bg-white/10 hover:text-white"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            </motion.div>
                        );
                    })}
                </AnimatePresence>
            </div>
        </ToastContext.Provider>
    );
}

export function useToast() {
    const ctx = useContext(ToastContext);
    if (!ctx) {
        throw new Error("useToast must be used within ToastProvider");
    }
    return ctx;
}
