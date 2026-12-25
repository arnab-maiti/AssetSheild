import { useCallback, useEffect, useState } from "react";
import { UserCheck, UserX, RefreshCw } from "lucide-react";
import { approveIssuerApi, listIssuersApi } from "../../api/client.js";
import { useToast } from "../../contexts/ToastContext.jsx";
import {
    GlassCard,
    GlassButton,
    StatusBadge,
} from "../../components/ui/GlassPrimitives.jsx";
import {
    DataTable,
    LoadingScreen,
    PageTransition,
} from "../../components/ui/Feedback.jsx";
import {
    extractApiError,
    formatDateTime,
    truncateAddress,
} from "../../utils/format.js";

export function IssuerApprovalsPage() {
    const { notify } = useToast();
    const [issuers, setIssuers] = useState([]);
    const [statusFilter, setStatusFilter] = useState("all");
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState(null);
    const [error, setError] = useState("");

    const loadIssuers = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await listIssuersApi({
                page: 1,
                limit: 50,
                status: statusFilter,
            });
            setIssuers(response.data?.items || []);
        } catch (err) {
            setError(extractApiError(err).message);
        } finally {
            setLoading(false);
        }
    }, [statusFilter]);

    useEffect(() => {
        loadIssuers();
    }, [loadIssuers]);

    const handleToggle = async (issuer, nextActive) => {
        setBusyId(issuer.id);
        try {
            const response = await approveIssuerApi(issuer.id, nextActive);
            notify({
                type: "success",
                title: nextActive ? "Issuer Approved" : "Issuer Deactivated",
                message: response.message,
            });
            await loadIssuers();
        } catch (err) {
            notify({
                type: "error",
                title: "Update Failed",
                message: extractApiError(err).message,
            });
        } finally {
            setBusyId(null);
        }
    };

    const columns = [
        {
            key: "name",
            label: "Authority",
            render: (row) => (
                <div>
                    <p className="font-semibold text-white">{row.name}</p>
                    <p className="text-xs text-white/55">{row.email}</p>
                </div>
            ),
        },
        {
            key: "wallet_address",
            label: "Wallet",
            render: (row) => (
                <span className="font-mono text-xs text-purple-200">
                    {row.wallet_address ? truncateAddress(row.wallet_address, 8, 6) : "—"}
                </span>
            ),
        },
        {
            key: "is_active",
            label: "Status",
            render: (row) => (
                <StatusBadge
                    status={row.is_active ? "active" : "pending"}
                    label={row.is_active ? "Approved" : "Pending"}
                />
            ),
        },
        {
            key: "created_at",
            label: "Registered",
            render: (row) => (
                <span className="text-xs text-white/60">
                    {formatDateTime(row.created_at)}
                </span>
            ),
        },
        {
            key: "actions",
            label: "Actions",
            render: (row) =>
                row.is_active ? (
                    <GlassButton
                        variant="danger"
                        size="sm"
                        loading={busyId === row.id}
                        onClick={() => handleToggle(row, false)}
                    >
                        <UserX className="h-3.5 w-3.5" />
                        Revoke
                    </GlassButton>
                ) : (
                    <GlassButton
                        variant="primary"
                        size="sm"
                        loading={busyId === row.id}
                        onClick={() => handleToggle(row, true)}
                    >
                        <UserCheck className="h-3.5 w-3.5" />
                        Approve
                    </GlassButton>
                ),
        },
    ];

    return (
        <PageTransition className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="text-xs font-medium uppercase tracking-widest text-purple-300">
                        Admin Only · Authority Management
                    </p>
                    <h1 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">
                        Issuer <span className="violet-text-gradient">Approvals</span>
                    </h1>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {["all", "pending", "active"].map((filter) => (
                        <button
                            key={filter}
                            type="button"
                            onClick={() => setStatusFilter(filter)}
                            className={`rounded-full border px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide transition ${
                                statusFilter === filter
                                    ? "border-purple-300/50 bg-purple-600/40 text-white"
                                    : "border-purple-200/15 bg-white/[0.03] text-purple-100/65 hover:bg-white/[0.08]"
                            }`}
                        >
                            {filter}
                        </button>
                    ))}
                    <GlassButton variant="secondary" size="sm" onClick={loadIssuers}>
                        <RefreshCw className="h-3.5 w-3.5" />
                    </GlassButton>
                </div>
            </div>

            {error && (
                <div
                    role="alert"
                    className="rounded-2xl border border-rose-400/35 bg-rose-950/50 px-4 py-3 text-xs text-rose-200"
                >
                    {error}
                </div>
            )}

            <GlassCard className="p-6">
                {loading ? (
                    <LoadingScreen label="Loading issuer accounts…" />
                ) : (
                    <DataTable
                        columns={columns}
                        rows={issuers}
                        emptyTitle="No issuer accounts found"
                        emptyDescription="Newly registered email/password and Google Issuer accounts appear here awaiting approval."
                    />
                )}
            </GlassCard>
        </PageTransition>
    );
}
