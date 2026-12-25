import { forwardRef } from "react";

export const GlassCard = forwardRef(function GlassCard(
    { children, className = "", hover = false, as: Component = "div", ...props },
    ref
) {
    return (
        <Component
            ref={ref}
            className={`glass-panel rounded-3xl ${hover ? "glass-card-hover" : ""} ${className}`}
            {...props}
        >
            {children}
        </Component>
    );
});

export function GlassButton({
    children,
    variant = "primary",
    size = "md",
    className = "",
    loading = false,
    disabled = false,
    type = "button",
    ...props
}) {
    const variants = {
        primary:
            "bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 text-white shadow-violetButton border border-purple-300/40 hover:brightness-110 hover:shadow-[0_0_32px_rgba(168,85,247,0.75)]",
        secondary:
            "bg-white/[0.06] text-white border border-purple-200/20 backdrop-blur-xl hover:bg-white/[0.12] hover:border-purple-300/40",
        danger:
            "bg-gradient-to-r from-rose-600 to-red-600 text-white border border-rose-300/40 shadow-[0_0_24px_rgba(244,63,94,0.4)] hover:brightness-110",
        ghost:
            "bg-transparent text-purple-200/80 border border-transparent hover:bg-white/[0.07] hover:text-white",
    };

    const sizes = {
        sm: "px-3.5 py-2 text-xs rounded-xl gap-1.5",
        md: "px-5 py-2.5 text-sm rounded-2xl gap-2",
        lg: "px-7 py-3.5 text-sm font-semibold rounded-2xl gap-2.5",
    };

    return (
        <button
            type={type}
            disabled={disabled || loading}
            className={`inline-flex items-center justify-center font-medium transition-all duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 ${variants[variant]} ${sizes[size]} ${className}`}
            {...props}
        >
            {loading && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            )}
            {children}
        </button>
    );
}

const TONE_CLASSES = {
    emerald: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
    rose: "border-rose-400/35 bg-rose-500/15 text-rose-200",
    amber: "border-amber-400/35 bg-amber-500/15 text-amber-200",
    orange: "border-orange-400/35 bg-orange-500/15 text-orange-200",
    red: "border-red-400/35 bg-red-500/15 text-red-200",
    violet: "border-violet-400/40 bg-violet-500/20 text-violet-200",
    sky: "border-sky-400/35 bg-sky-500/15 text-sky-200",
    slate: "border-white/20 bg-white/10 text-white/80",
};

const DOT_CLASSES = {
    emerald: "bg-emerald-400",
    rose: "bg-rose-400",
    amber: "bg-amber-400",
    orange: "bg-orange-400",
    red: "bg-red-400",
    violet: "bg-violet-400",
    sky: "bg-sky-400",
    slate: "bg-white/60",
};

export function StatusBadge({ status, label, tone }) {
    const normalized = String(status || "unknown").toLowerCase();
    const fallbackMap = {
        active: { label: "Active", tone: "emerald" },
        verified: { label: "Verified", tone: "emerald" },
        healthy: { label: "Healthy", tone: "emerald" },
        completed: { label: "Completed", tone: "emerald" },
        revoked: { label: "Revoked", tone: "rose" },
        mint_failed: { label: "Mint Failed", tone: "rose" },
        failed: { label: "Failed", tone: "rose" },
        offline: { label: "Offline", tone: "rose" },
        expired: { label: "Expired", tone: "amber" },
        unavailable: { label: "Unavailable", tone: "amber" },
        suspended: { label: "Suspended", tone: "orange" },
        fraud_detected: { label: "Fraud Detected", tone: "red" },
        pending_mint: { label: "Pending Mint", tone: "violet" },
        pending: { label: "Pending", tone: "violet" },
        processing: { label: "Processing", tone: "sky" },
    };

    const resolved = fallbackMap[normalized] || {
        label: label || normalized.replace(/_/g, " "),
        tone: tone || "slate",
    };

    const finalTone = tone || resolved.tone;
    const finalLabel = label || resolved.label;

    return (
        <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-wide uppercase ${TONE_CLASSES[finalTone] || TONE_CLASSES.slate}`}
        >
            <span
                className={`h-1.5 w-1.5 rounded-full ${DOT_CLASSES[finalTone] || DOT_CLASSES.slate}`}
            />
            {finalLabel}
        </span>
    );
}
