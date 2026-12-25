import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    Activity,
    ArrowRight,
    Ban,
    Boxes,
    Clock,
    RefreshCw,
    ShieldCheck,
    UserCheck,
    Plus,
} from "lucide-react";
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    Tooltip,
    CartesianGrid,
} from "recharts";
import { getDashboardStatsApi } from "../../api/client.js";
import { useAuth } from "../../contexts/AuthContext.jsx";
import { useSessionData } from "../../contexts/SessionDataContext.jsx";
import {
    GlassCard,
    GlassButton,
    StatusBadge,
} from "../../components/ui/GlassPrimitives.jsx";
import {
    DataTable,
    PageTransition,
    SkeletonCard,
} from "../../components/ui/Feedback.jsx";
import {
    extractApiError,
    formatDateTime,
    KNOWN_CONTRACTS,
    truncateAddress,
} from "../../utils/format.js";

export function DashboardPage() {
    const { user, isAdmin, isIssuer } = useAuth();
    const { health, refreshHealth } = useSessionData();

    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const loadStats = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await getDashboardStatsApi();
            setStats(response.data);
        } catch (err) {
            setError(extractApiError(err).message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadStats();
    }, [loadStats]);

    const handleRefresh = () => {
        refreshHealth();
        loadStats();
    };

    const byStatus = stats?.by_status ?? {};
    const chartData = [
        { name: "Active", count: byStatus.active || 0 },
        { name: "Pending", count: byStatus.pending_mint || 0 },
        { name: "Revoked", count: byStatus.revoked || 0 },
        { name: "Expired", count: byStatus.expired || 0 },
        { name: "Suspended", count: byStatus.suspended || 0 },
        { name: "Failed", count: byStatus.mint_failed || 0 },
        { name: "Fraud", count: byStatus.fraud_detected || 0 },
    ];

    const activityColumns = [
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
                <span className="font-mono text-xs text-purple-200">
                    {row.event_type}
                </span>
            ),
        },
        {
            key: "asset_title",
            label: "Asset",
            render: (row) => (
                <Link
                    to={`/assets/${row.asset_id}`}
                    className="font-medium text-white hover:text-purple-300"
                >
                    {row.asset_title || row.asset_id}
                </Link>
            ),
        },
        {
            key: "asset_status",
            label: "Asset Status",
            render: (row) => <StatusBadge status={row.asset_status || "unknown"} />,
        },
    ];

    return (
        <PageTransition className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="text-xs font-medium uppercase tracking-widest text-purple-300">
                        {user?.role} Workspace · Live PostgreSQL Telemetry
                    </p>
                    <h1 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">
                        Welcome back, <span className="violet-text-gradient">{user?.name}</span>
                    </h1>
                </div>

                <div className="flex flex-wrap gap-2.5">
                    <GlassButton variant="secondary" size="sm" onClick={handleRefresh}>
                        <RefreshCw className="h-3.5 w-3.5" />
                        Refresh Data
                    </GlassButton>
                    {isIssuer && (
                        <Link to="/assets/new">
                            <GlassButton variant="primary" size="sm">
                                <Plus className="h-3.5 w-3.5" />
                                Create Asset
                            </GlassButton>
                        </Link>
                    )}
                    {isAdmin && (
                        <Link to="/revocation">
                            <GlassButton variant="primary" size="sm">
                                <Ban className="h-3.5 w-3.5" />
                                Revocation Console
                            </GlassButton>
                        </Link>
                    )}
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

            {/* Live Database Metric Cards */}
            {loading ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <SkeletonCard />
                    <SkeletonCard />
                    <SkeletonCard />
                    <SkeletonCard />
                </div>
            ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <GlassCard hover className="p-5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs text-purple-100/65">
                                {isAdmin ? "Total Assets" : "Your Assets"}
                            </span>
                            <Boxes className="h-4 w-4 text-violet-300" />
                        </div>
                        <p className="mt-3 font-display text-3xl font-bold text-white">
                            {stats?.total_assets ?? 0}
                        </p>
                        <p className="mt-1 text-[11px] text-white/50">
                            Scope: {stats?.scope === "all" ? "All records" : "Issuer owned"}
                        </p>
                    </GlassCard>

                    <GlassCard hover className="p-5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs text-purple-100/65">Active Assets</span>
                            <ShieldCheck className="h-4 w-4 text-emerald-300" />
                        </div>
                        <p className="mt-3 font-display text-3xl font-bold text-emerald-300">
                            {byStatus.active || 0}
                        </p>
                        <p className="mt-1 text-[11px] text-white/50">
                            Eligible for verification
                        </p>
                    </GlassCard>

                    <GlassCard hover className="p-5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs text-purple-100/65">Pending Mint</span>
                            <Clock className="h-4 w-4 text-purple-300" />
                        </div>
                        <p className="mt-3 font-display text-3xl font-bold text-purple-200">
                            {byStatus.pending_mint || 0}
                        </p>
                        <p className="mt-1 text-[11px] text-white/50">
                            Failed: {byStatus.mint_failed || 0}
                        </p>
                    </GlassCard>

                    <GlassCard hover className="p-5">
                        <div className="flex items-center justify-between">
                            <span className="text-xs text-purple-100/65">Revoked Assets</span>
                            <Ban className="h-4 w-4 text-rose-300" />
                        </div>
                        <p className="mt-3 font-display text-3xl font-bold text-rose-300">
                            {byStatus.revoked || 0}
                        </p>
                        <p className="mt-1 text-[11px] text-white/50">
                            {stats?.outbox
                                ? `Outbox pending: ${stats.outbox.pending}`
                                : `API: ${health.status}`}
                        </p>
                    </GlassCard>
                </div>
            )}

            <div className="grid gap-6 lg:grid-cols-12">
                <GlassCard className="p-6 lg:col-span-7">
                    <div className="mb-4 flex items-center justify-between">
                        <div>
                            <h2 className="font-display text-lg font-semibold text-white">
                                Asset Status Distribution
                            </h2>
                            <p className="text-xs text-white/55">
                                Live counts aggregated from PostgreSQL.
                            </p>
                        </div>
                        <Link
                            to="/analytics"
                            className="inline-flex items-center gap-1 text-xs text-purple-300 hover:text-white"
                        >
                            Full Analytics <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                    </div>
                    <div className="h-64 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={chartData}>
                                <CartesianGrid
                                    strokeDasharray="3 3"
                                    stroke="rgba(196,181,253,0.12)"
                                />
                                <XAxis
                                    dataKey="name"
                                    stroke="#c4b5fd"
                                    fontSize={11}
                                    tickLine={false}
                                />
                                <YAxis
                                    allowDecimals={false}
                                    stroke="#c4b5fd"
                                    fontSize={12}
                                    tickLine={false}
                                />
                                <Tooltip
                                    contentStyle={{
                                        background: "rgba(12,7,24,0.92)",
                                        border: "1px solid rgba(196,181,253,0.28)",
                                        borderRadius: "14px",
                                        color: "#fff",
                                        fontSize: "12px",
                                    }}
                                />
                                <Bar
                                    dataKey="count"
                                    fill="url(#violetBar)"
                                    radius={[10, 10, 0, 0]}
                                />
                                <defs>
                                    <linearGradient id="violetBar" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="#c084fc" />
                                        <stop offset="100%" stopColor="#6d28d9" />
                                    </linearGradient>
                                </defs>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                </GlassCard>

                <GlassCard className="flex flex-col justify-between p-6 lg:col-span-5">
                    <div>
                        <h2 className="font-display text-lg font-semibold text-white">
                            System & Network Status
                        </h2>
                        <p className="mt-1 text-xs text-white/55">
                            Public reads operate without any private key signer.
                        </p>
                        <div className="mt-5 space-y-3 text-xs">
                            <div className="flex items-center justify-between rounded-2xl border border-purple-200/12 bg-white/[0.03] px-4 py-3">
                                <span className="flex items-center gap-2 text-white/60">
                                    <Activity
                                        className={`h-3.5 w-3.5 ${
                                            health.online
                                                ? "text-emerald-400"
                                                : "text-rose-400"
                                        }`}
                                    />
                                    Backend API
                                </span>
                                <StatusBadge status={health.online ? "healthy" : "offline"} />
                            </div>
                            <div className="flex items-center justify-between rounded-2xl border border-purple-200/12 bg-white/[0.03] px-4 py-3">
                                <span className="text-white/60">Asset NFT Contract</span>
                                <span className="font-mono text-purple-200">
                                    {truncateAddress(KNOWN_CONTRACTS.assetNft, 8, 6)}
                                </span>
                            </div>
                            <div className="flex items-center justify-between rounded-2xl border border-purple-200/12 bg-white/[0.03] px-4 py-3">
                                <span className="text-white/60">Revocation Registry</span>
                                <StatusBadge status="unavailable" label="Pending Deploy" />
                            </div>
                            {stats?.outbox && (
                                <div className="flex items-center justify-between rounded-2xl border border-purple-200/12 bg-white/[0.03] px-4 py-3">
                                    <span className="text-white/60">Outbox Queue</span>
                                    <span className="font-mono text-[11px] text-purple-100">
                                        {stats.outbox.pending} pend · {stats.outbox.completed} done ·{" "}
                                        {stats.outbox.failed} fail
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="mt-6 flex flex-wrap gap-2.5">
                        <Link to="/verify" className="flex-1">
                            <GlassButton variant="secondary" size="sm" className="w-full">
                                <ShieldCheck className="h-3.5 w-3.5" />
                                Verify Asset
                            </GlassButton>
                        </Link>
                        {isAdmin && (
                            <Link to="/admin/issuers" className="flex-1">
                                <GlassButton variant="secondary" size="sm" className="w-full">
                                    <UserCheck className="h-3.5 w-3.5" />
                                    Issuers
                                </GlassButton>
                            </Link>
                        )}
                    </div>
                </GlassCard>
            </div>

            <GlassCard className="p-6">
                <div className="mb-4 flex items-center justify-between">
                    <h2 className="font-display text-lg font-semibold text-white">
                        Recent Database Audit Events
                    </h2>
                    <Link
                        to="/analytics"
                        className="text-xs text-purple-300 hover:text-white"
                    >
                        View all →
                    </Link>
                </div>
                <DataTable
                    columns={activityColumns}
                    rows={stats?.recent_events || []}
                    emptyTitle="No asset events found"
                    emptyDescription="Events recorded by PostgreSQL during registration, minting, status changes, and revocation appear here."
                />
            </GlassCard>
        </PageTransition>
    );
}
