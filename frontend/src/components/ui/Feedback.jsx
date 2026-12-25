import { motion, AnimatePresence } from "framer-motion";
import { AlertTriangle, ShieldAlert, Info } from "lucide-react";
import { GlassButton } from "./GlassPrimitives.jsx";

export function PageTransition({ children, className = "" }) {
    return (
        <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className={className}
        >
            {children}
        </motion.div>
    );
}

export function LoadingScreen({ label = "Initializing AssetShield…" }) {
    return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-6">
            <div className="relative h-14 w-14">
                <div className="absolute inset-0 rounded-full border-2 border-purple-500/20" />
                <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-purple-400 border-r-fuchsia-500" />
                <div className="absolute inset-3 rounded-full bg-purple-500/15 blur-sm" />
            </div>
            <p className="text-sm font-medium tracking-wide text-purple-200/80">
                {label}
            </p>
        </div>
    );
}

export function SkeletonCard({ className = "h-28" }) {
    return (
        <div
            className={`glass-panel animate-pulse rounded-3xl bg-white/[0.03] ${className}`}
        />
    );
}

export function ApiLimitNotice({ title, children }) {
    return (
        <div className="flex items-start gap-3 rounded-2xl border border-violet-400/25 bg-violet-950/35 px-4 py-3.5 text-xs leading-relaxed text-violet-100/85 backdrop-blur-xl">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
            <div>
                {title && <p className="font-semibold text-white">{title}</p>}
                <div className={title ? "mt-1 text-violet-100/80" : ""}>{children}</div>
            </div>
        </div>
    );
}

export function ConfirmDialog({
    open,
    title,
    description,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    variant = "danger",
    loading = false,
    onConfirm,
    onCancel,
    children,
}) {
    return (
        <AnimatePresence>
            {open && (
                <div
                    role="dialog"
                    aria-modal="true"
                    className="fixed inset-0 z-[110] flex items-center justify-center p-4"
                >
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={loading ? undefined : onCancel}
                        className="absolute inset-0 bg-black/75 backdrop-blur-md"
                    />
                    <motion.div
                        initial={{ opacity: 0, scale: 0.94, y: 12 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 8 }}
                        transition={{ duration: 0.22 }}
                        className="glass-panel relative z-10 w-full max-w-md rounded-3xl border-rose-300/25 p-6 shadow-[0_32px_90px_rgba(0,0,0,0.95)]"
                    >
                        <div className="flex items-start gap-3.5">
                            <div
                                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${
                                    variant === "danger"
                                        ? "border-rose-400/35 bg-rose-500/15 text-rose-300"
                                        : "border-violet-400/35 bg-violet-500/15 text-violet-300"
                                }`}
                            >
                                {variant === "danger" ? (
                                    <ShieldAlert className="h-5 w-5" />
                                ) : (
                                    <AlertTriangle className="h-5 w-5" />
                                )}
                            </div>
                            <div className="min-w-0 flex-1">
                                <h3 className="font-display text-lg font-semibold text-white">
                                    {title}
                                </h3>
                                {description && (
                                    <p className="mt-1.5 text-sm leading-relaxed text-white/70">
                                        {description}
                                    </p>
                                )}
                            </div>
                        </div>

                        {children && <div className="mt-4">{children}</div>}

                        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
                            <GlassButton
                                variant="secondary"
                                size="sm"
                                disabled={loading}
                                onClick={onCancel}
                            >
                                {cancelLabel}
                            </GlassButton>
                            <GlassButton
                                variant={variant === "danger" ? "danger" : "primary"}
                                size="sm"
                                loading={loading}
                                onClick={onConfirm}
                            >
                                {confirmLabel}
                            </GlassButton>
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    );
}

export function DataTable({
    columns,
    rows,
    emptyTitle = "No records to display",
    emptyDescription = "Records will appear here once available.",
    keyField = "id",
}) {
    if (!rows || rows.length === 0) {
        return (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-purple-300/20 bg-white/[0.02] px-6 py-12 text-center">
                <p className="text-sm font-semibold text-white/85">{emptyTitle}</p>
                <p className="mt-1 max-w-md text-xs text-white/55">{emptyDescription}</p>
            </div>
        );
    }

    return (
        <div className="overflow-x-auto rounded-2xl border border-purple-200/12">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
                <thead>
                    <tr className="border-b border-purple-200/12 bg-white/[0.03] text-[11px] uppercase tracking-wider text-purple-200/70">
                        {columns.map((col) => (
                            <th key={col.key} className="px-4 py-3 font-semibold">
                                {col.label}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody className="divide-y divide-purple-200/10">
                    {rows.map((row, idx) => (
                        <tr
                            key={row[keyField] ?? idx}
                            className="transition-colors hover:bg-purple-500/[0.06]"
                        >
                            {columns.map((col) => (
                                <td key={col.key} className="px-4 py-3.5 text-white/85">
                                    {col.render ? col.render(row) : row[col.key] ?? "—"}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
