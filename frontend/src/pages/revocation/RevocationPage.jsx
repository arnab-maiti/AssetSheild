import { useCallback, useEffect, useState } from "react";
import { Ban, ShieldAlert, Hash } from "lucide-react";
import {
    listAssetsApi,
    listEventsApi,
    revokeAssetApi,
    updateAssetStatusApi,
} from "../../api/client.js";
import { useToast } from "../../contexts/ToastContext.jsx";
import {
    GlassCard,
    GlassButton,
    StatusBadge,
} from "../../components/ui/GlassPrimitives.jsx";
import {
    ConfirmDialog,
    DataTable,
    PageTransition,
} from "../../components/ui/Feedback.jsx";
import {
    extractApiError,
    formatDateTime,
    isValidEvidenceHash,
    isValidUuid,
    truncateHash,
} from "../../utils/format.js";

const NON_REVOCATION_STATUSES = [
    "active",
    "suspended",
    "expired",
    "fraud_detected",
    "pending_mint",
    "mint_failed",
];

export function RevocationPage() {
    const { notify } = useToast();

    const [eligibleAssets, setEligibleAssets] = useState([]);
    const [revocationLogs, setRevocationLogs] = useState([]);
    const [assetId, setAssetId] = useState("");
    const [evidenceHash, setEvidenceHash] = useState("");
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [lastResponse, setLastResponse] = useState(null);

    const [statusTargetId, setStatusTargetId] = useState("");
    const [nextStatus, setNextStatus] = useState("suspended");
    const [statusLoading, setStatusLoading] = useState(false);

    const loadData = useCallback(async () => {
        try {
            const [assetsRes, eventsRes] = await Promise.all([
                listAssetsApi({ page: 1, limit: 20, status: "active" }),
                listEventsApi({
                    page: 1,
                    limit: 20,
                    eventType: "asset_revocation_requested",
                }),
            ]);
            setEligibleAssets(assetsRes.data?.items || []);
            setRevocationLogs(eventsRes.data?.items || []);
        } catch {
            // Keep manual UUID inputs functional even if list load fails transiently.
        }
    }, []);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const openConfirm = (event) => {
        event.preventDefault();
        setError("");
        if (!isValidUuid(assetId)) {
            setError("Enter a valid Asset UUID.");
            return;
        }
        if (!isValidEvidenceHash(evidenceHash)) {
            setError(
                "Evidence hash must be a non-zero 0x-prefixed 64-character hexadecimal SHA-256 hash."
            );
            return;
        }
        setConfirmOpen(true);
    };

    const handleConfirmRevoke = async () => {
        setSubmitting(true);
        setError("");
        try {
            const response = await revokeAssetApi(assetId.trim(), evidenceHash.trim());
            const payload = response?.data;
            setLastResponse(payload);
            notify({
                type: "success",
                title: "Revocation Queued",
                message: "Asset marked revoked and queued atomically in blockchain_outbox.",
            });
            setConfirmOpen(false);
            setEvidenceHash("");
            await loadData();
        } catch (err) {
            const parsed = extractApiError(err);
            setError(parsed.message);
            setConfirmOpen(false);
            notify({
                type: "error",
                title: "Revocation Rejected",
                message: parsed.message,
            });
        } finally {
            setSubmitting(false);
        }
    };

    const handleStatusUpdate = async (event) => {
        event.preventDefault();
        if (!isValidUuid(statusTargetId)) {
            notify({
                type: "error",
                title: "Invalid UUID",
                message: "Enter a valid Asset UUID.",
            });
            return;
        }
        setStatusLoading(true);
        try {
            await updateAssetStatusApi(statusTargetId.trim(), nextStatus);
            notify({
                type: "success",
                title: "Status Updated",
                message: `Asset moved to ${nextStatus}.`,
            });
            await loadData();
        } catch (err) {
            notify({
                type: "error",
                title: "Status Update Failed",
                message: extractApiError(err).message,
            });
        } finally {
            setStatusLoading(false);
        }
    };

    const columns = [
        {
            key: "created_at",
            label: "Time",
            render: (row) => (
                <span className="text-xs text-white/65">
                    {formatDateTime(row.created_at)}
                </span>
            ),
        },
        {
            key: "event_type",
            label: "Event",
            render: (row) => (
                <span className="font-mono text-xs text-purple-200">{row.event_type}</span>
            ),
        },
        {
            key: "asset_title",
            label: "Asset",
            render: (row) => (
                <span className="text-sm text-white">
                    {row.asset_title || truncateHash(row.asset_id, 8, 6)}
                </span>
            ),
        },
        {
            key: "asset_status",
            label: "Status",
            render: (row) => <StatusBadge status={row.asset_status || "revoked"} />,
        },
    ];

    return (
        <PageTransition className="space-y-6">
            <div>
                <p className="text-xs font-medium uppercase tracking-widest text-rose-300">
                    Admin Only · Irreversible Workflow
                </p>
                <h1 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">
                    Revocation <span className="violet-text-gradient">Control</span>
                </h1>
            </div>

            <div className="flex items-start gap-3 rounded-2xl border border-rose-400/30 bg-rose-950/35 px-4 py-3.5 text-xs leading-relaxed text-rose-100/90 backdrop-blur-xl">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
                <p>
                    Revocation is <strong>permanent and irreversible</strong>. The frontend
                    never signs blockchain transactions or handles private keys — submitting
                    this form calls <code>POST /api/assets/:id/revoke</code>, which updates
                    PostgreSQL and inserts an <code>ASSET_REVOCATION_REQUESTED</code> outbox
                    event atomically for the backend worker.
                </p>
            </div>

            <div className="grid gap-6 lg:grid-cols-12">
                <GlassCard className="p-6 lg:col-span-7">
                    <h2 className="font-display text-xl font-semibold text-white">
                        Queue Permanent Revocation
                    </h2>
                    <p className="mt-1 text-xs text-white/60">
                        Only <code>active</code> assets with valid token IDs are eligible.
                    </p>

                    {eligibleAssets.length > 0 && (
                        <div className="mt-4">
                            <p className="mb-2 text-[11px] uppercase tracking-wider text-purple-200/65">
                                Eligible active assets from PostgreSQL
                            </p>
                            <div className="flex flex-wrap gap-2">
                                {eligibleAssets.map((asset) => (
                                    <button
                                        key={asset.id}
                                        type="button"
                                        onClick={() => setAssetId(asset.id)}
                                        className={`rounded-xl border px-3 py-1.5 text-xs transition ${
                                            assetId === asset.id
                                                ? "border-purple-300 bg-purple-600/45 text-white"
                                                : "border-purple-300/25 bg-purple-500/10 text-purple-100 hover:border-purple-300/50 hover:bg-purple-500/20"
                                        }`}
                                    >
                                        {asset.title}{" "}
                                        {asset.token_id ? `(#${asset.token_id})` : ""}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {error && (
                        <div
                            role="alert"
                            className="mt-4 rounded-2xl border border-rose-400/35 bg-rose-950/50 px-4 py-3 text-xs text-rose-200"
                        >
                            {error}
                        </div>
                    )}

                    <form onSubmit={openConfirm} className="mt-5 space-y-4">
                        <div>
                            <label
                                htmlFor="revoke-asset-id"
                                className="mb-1.5 block text-xs font-medium text-purple-100/80"
                            >
                                Asset UUID *
                            </label>
                            <input
                                id="revoke-asset-id"
                                type="text"
                                required
                                value={assetId}
                                onChange={(e) => setAssetId(e.target.value)}
                                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                                className="glass-input w-full rounded-2xl px-4 py-3 font-mono text-xs text-white placeholder:text-white/30"
                            />
                        </div>

                        <div>
                            <label
                                htmlFor="revoke-evidence"
                                className="mb-1.5 block text-xs font-medium text-purple-100/80"
                            >
                                Evidence Hash (0x-prefixed 32-byte SHA-256 hex) *
                            </label>
                            <div className="relative">
                                <Hash className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-purple-300/60" />
                                <input
                                    id="revoke-evidence"
                                    type="text"
                                    required
                                    value={evidenceHash}
                                    onChange={(e) => setEvidenceHash(e.target.value)}
                                    placeholder="0x…"
                                    className="glass-input w-full rounded-2xl py-3 pl-10 pr-4 font-mono text-xs text-white placeholder:text-white/30"
                                />
                            </div>
                        </div>

                        <GlassButton type="submit" variant="danger" size="lg" className="w-full">
                            <Ban className="h-4 w-4" />
                            Request Irreversible Revocation
                        </GlassButton>
                    </form>

                    {lastResponse && (
                        <div className="mt-5 rounded-2xl border border-emerald-400/30 bg-emerald-950/35 p-4 text-xs">
                            <p className="font-semibold text-emerald-200">
                                Revocation Accepted (HTTP 202)
                            </p>
                            <div className="mt-2 space-y-1 font-mono text-[11px] text-emerald-100/85">
                                <p>Asset Status: {lastResponse.asset?.status}</p>
                                <p>Outbox Status: {lastResponse.outbox?.status}</p>
                                <p className="break-all">
                                    Dedupe Key: {lastResponse.outbox?.dedupe_key}
                                </p>
                            </div>
                        </div>
                    )}
                </GlassCard>

                <GlassCard className="p-6 lg:col-span-5">
                    <h2 className="font-display text-xl font-semibold text-white">
                        Lifecycle Status Transition
                    </h2>
                    <p className="mt-1 text-xs text-white/60">
                        Uses <code>PATCH /api/assets/:id/status</code>. Direct transition to{" "}
                        <code>revoked</code> is blocked server-side.
                    </p>

                    <form onSubmit={handleStatusUpdate} className="mt-5 space-y-4">
                        <div>
                            <label
                                htmlFor="status-asset-id"
                                className="mb-1.5 block text-xs font-medium text-purple-100/80"
                            >
                                Asset UUID
                            </label>
                            <input
                                id="status-asset-id"
                                type="text"
                                required
                                value={statusTargetId}
                                onChange={(e) => setStatusTargetId(e.target.value)}
                                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                                className="glass-input w-full rounded-2xl px-4 py-3 font-mono text-xs text-white placeholder:text-white/30"
                            />
                        </div>

                        <div>
                            <label
                                htmlFor="status-select"
                                className="mb-1.5 block text-xs font-medium text-purple-100/80"
                            >
                                Target Status
                            </label>
                            <select
                                id="status-select"
                                value={nextStatus}
                                onChange={(e) => setNextStatus(e.target.value)}
                                className="glass-input w-full rounded-2xl px-4 py-3 text-sm text-white"
                            >
                                {NON_REVOCATION_STATUSES.map((st) => (
                                    <option key={st} value={st} className="bg-[#0b0616]">
                                        {st}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <GlassButton
                            type="submit"
                            variant="secondary"
                            size="md"
                            loading={statusLoading}
                            className="w-full"
                        >
                            Update Asset Status
                        </GlassButton>
                    </form>
                </GlassCard>
            </div>

            <GlassCard className="p-6">
                <h2 className="mb-4 font-display text-lg font-semibold text-white">
                    Revocation Audit History
                </h2>
                <DataTable
                    columns={columns}
                    rows={revocationLogs}
                    emptyTitle="No revocation requests recorded"
                />
            </GlassCard>

            <ConfirmDialog
                open={confirmOpen}
                title="Confirm Permanent Revocation"
                description="This will immediately mark the asset as revoked in PostgreSQL and enqueue an irreversible on-chain revocation job. This action cannot be undone."
                confirmLabel="Revoke Permanently"
                variant="danger"
                loading={submitting}
                onConfirm={handleConfirmRevoke}
                onCancel={() => setConfirmOpen(false)}
            >
                <div className="space-y-1.5 rounded-2xl border border-rose-300/20 bg-black/40 p-3.5 font-mono text-[11px] text-white/80">
                    <p>Asset ID: {truncateHash(assetId.trim(), 12, 8)}</p>
                    <p className="break-all">Evidence: {evidenceHash.trim()}</p>
                </div>
            </ConfirmDialog>
        </PageTransition>
    );
}
