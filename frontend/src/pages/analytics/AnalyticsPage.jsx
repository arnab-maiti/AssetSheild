import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
    ResponsiveContainer,
    PieChart,
    Pie,
    Cell,
    Tooltip,
    Legend,
} from "recharts";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { getDashboardStatsApi, listEventsApi } from "../../api/client.js";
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
import { extractApiError, formatDateTime, truncateHash } from "../../utils/format.js";

const PIE_COLORS = ["#34d399", "#a855f7", "#fb7185", "#fbbf24", "#38bdf8", "#f97316", "#ef4444"];
const EVENT_FILTERS = [
    "all",
    "asset_registered",
    "asset_minted",
    "status_updated",
    "asset_revocation_requested",
    "asset_revocation_submitted",
    "asset_revocation_confirmed",
    "duplicate_detected",
];

export function AnalyticsPage() {
    const [stats, setStats] = useState(null);
    const [events, setEvents] = useState([]);
    const [pagination, setPagination] = useState({
        page: 1,
        limit: 15,
        total: 0,
        totalPages: 1,
    });
    const [page, setPage] = useState(1);
    const [eventTypeFilter, setEventTypeFilter] = useState("all");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const loadData = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const [statsRes, eventsRes] = await Promise.all([
                getDashboardStatsApi(),
                listEventsApi({ page, limit: 15, eventType: eventTypeFilter }),
            ]);
            setStats(statsRes.data);
            setEvents(eventsRes.data?.items || []);
            setPagination(
                eventsRes.data?.pagination || {
                    page,
                    limit: 15,
                    total: 0,
                    totalPages: 1,
                }
            );
        } catch (err) {
            setError(extractApiError(err).message);
        } finally {
            setLoading(false);
        }
    }, [page, eventTypeFilter]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    const distribution = useMemo(() => {
        const byStatus = stats?.by_status ?? {};
        return Object.entries(byStatus)
            .filter(([, count]) => count > 0)
            .map(([name, value]) => ({ name, value }));
    }, [stats]);

    const columns = [
        {
            key: "created_at",
            label: "Timestamp",
            render: (row) => (
                <span className="text-xs text-white/65">
                    {formatDateTime(row.created_at)}
                </span>
            ),
        },
        {
            key: "event_type",
            label: "Event Type",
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
                    {row.asset_title || truncateHash(row.asset_id, 8, 6)}
                </Link>
            ),
        },
        {
            key: "asset_status",
            label: "Status",
            render: (row) => <StatusBadge status={row.asset_status || "unknown"} />,
        },
    ];

    return (
        <PageTransition className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="text-xs font-medium uppercase tracking-widest text-purple-300">
                        Live PostgreSQL Telemetry & Audit
                    </p>
                    <h1 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">
                        Analytics & <span className="violet-text-gradient">Audit Trail</span>
                    </h1>
                </div>

                <GlassButton variant="secondary" size="sm" onClick={loadData}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                </GlassButton>
            </div>

            {error && (
                <div
                    role="alert"
                    className="rounded-2xl border border-rose-400/35 bg-rose-950/50 px-4 py-3 text-xs text-rose-200"
                >
                    {error}
                </div>
            )}

            {loading ? (
                <LoadingScreen label="Loading analytics from PostgreSQL…" />
            ) : (
                <div className="grid gap-6 lg:grid-cols-12">
                    <GlassCard className="p-6 lg:col-span-5">
                        <h2 className="font-display text-lg font-semibold text-white">
                            Asset Status Distribution
                        </h2>
                        <p className="text-xs text-white/55">
                            Total assets in scope: {stats?.total_assets ?? 0}
                        </p>
                        <div className="mt-4 h-72 w-full">
                            {distribution.length === 0 ? (
                                <div className="flex h-full items-center justify-center rounded-2xl border border-dashed border-purple-300/20 text-xs text-white/50">
                                    No asset records in scope.
                                </div>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie
                                            data={distribution}
                                            dataKey="value"
                                            nameKey="name"
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={58}
                                            outerRadius={92}
                                            paddingAngle={4}
                                        >
                                            {distribution.map((entry, idx) => (
                                                <Cell
                                                    key={entry.name}
                                                    fill={PIE_COLORS[idx % PIE_COLORS.length]}
                                                />
                                            ))}
                                        </Pie>
                                        <Tooltip
                                            contentStyle={{
                                                background: "rgba(12,7,24,0.94)",
                                                border: "1px solid rgba(196,181,253,0.3)",
                                                borderRadius: "12px",
                                                color: "#fff",
                                            }}
                                        />
                                        <Legend wrapperStyle={{ fontSize: "12px" }} />
                                    </PieChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                    </GlassCard>

                    <GlassCard className="p-6 lg:col-span-7">
                        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                            <h2 className="font-display text-lg font-semibold text-white">
                                Audit Events Log
                            </h2>
                            <select
                                value={eventTypeFilter}
                                onChange={(e) => {
                                    setEventTypeFilter(e.target.value);
                                    setPage(1);
                                }}
                                className="glass-input rounded-xl px-3 py-1.5 text-xs text-white"
                            >
                                {EVENT_FILTERS.map((type) => (
                                    <option key={type} value={type} className="bg-[#0b0616]">
                                        {type === "all" ? "All event types" : type}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <DataTable
                            columns={columns}
                            rows={events}
                            emptyTitle="No events matching filter"
                        />

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-purple-100/70">
                            <span>
                                Page {pagination.page} of {pagination.totalPages} (
                                {pagination.total} total)
                            </span>
                            <div className="flex gap-2">
                                <GlassButton
                                    variant="secondary"
                                    size="sm"
                                    disabled={pagination.page <= 1}
                                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                                >
                                    <ChevronLeft className="h-3.5 w-3.5" />
                                    Prev
                                </GlassButton>
                                <GlassButton
                                    variant="secondary"
                                    size="sm"
                                    disabled={pagination.page >= pagination.totalPages}
                                    onClick={() =>
                                        setPage((p) =>
                                            Math.min(pagination.totalPages, p + 1)
                                        )
                                    }
                                >
                                    Next
                                    <ChevronRight className="h-3.5 w-3.5" />
                                </GlassButton>
                            </div>
                        </div>
                    </GlassCard>
                </div>
            )}
        </PageTransition>
    );
}
