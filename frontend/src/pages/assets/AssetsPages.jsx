import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
    Plus,
    Search,
    UploadCloud,
    ExternalLink,
    Copy,
    ShieldCheck,
    ArrowLeft,
    FileText,
    KeyRound,
    ChevronLeft,
    ChevronRight,
} from "lucide-react";
import {
    createAssetApi,
    getAssetByIdApi,
    listAssetsApi,
} from "../../api/client.js";
import { useAuth } from "../../contexts/AuthContext.jsx";
import { useSessionData } from "../../contexts/SessionDataContext.jsx";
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
    getEtherscanTxUrl,
    isValidEthereumAddress,
    safeExternalUrl,
    truncateHash,
} from "../../utils/format.js";

const STATUS_FILTERS = [
    "all",
    "active",
    "pending_mint",
    "revoked",
    "expired",
    "suspended",
    "fraud_detected",
    "mint_failed",
];

export function AssetsListPage() {
    const { isAuthenticated, isIssuer } = useAuth();
    const [search, setSearch] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [page, setPage] = useState(1);
    const [items, setItems] = useState([]);
    const [pagination, setPagination] = useState({
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 1,
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(search);
            setPage(1);
        }, 300);
        return () => clearTimeout(timer);
    }, [search]);

    const fetchAssets = useCallback(async () => {
        if (!isAuthenticated) {
            setItems([]);
            return;
        }
        setLoading(true);
        setError("");
        try {
            const response = await listAssetsApi({
                page,
                limit: 10,
                status: statusFilter,
                search: debouncedSearch,
            });
            setItems(response.data?.items || []);
            setPagination(
                response.data?.pagination || {
                    page,
                    limit: 10,
                    total: 0,
                    totalPages: 1,
                }
            );
        } catch (err) {
            setError(extractApiError(err).message);
        } finally {
            setLoading(false);
        }
    }, [isAuthenticated, page, statusFilter, debouncedSearch]);

    useEffect(() => {
        fetchAssets();
    }, [fetchAssets]);

    const columns = [
        {
            key: "title",
            label: "Asset",
            render: (row) => (
                <div>
                    <Link
                        to={`/assets/${row.id}`}
                        className="font-semibold text-white transition hover:text-purple-300"
                    >
                        {row.title || "Untitled Asset"}
                    </Link>
                    <p className="font-mono text-[11px] text-white/45">
                        {truncateHash(row.id, 8, 6)}
                    </p>
                </div>
            ),
        },
        {
            key: "token_id",
            label: "Token ID",
            render: (row) => (
                <span className="font-mono text-xs text-purple-200">
                    {row.token_id ? `#${row.token_id}` : "Pending"}
                </span>
            ),
        },
        {
            key: "status",
            label: "Status",
            render: (row) => <StatusBadge status={row.status} />,
        },
        {
            key: "tx_hash",
            label: "Tx Hash",
            render: (row) => {
                const url = getEtherscanTxUrl(row.tx_hash);
                return url ? (
                    <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-xs text-purple-300 hover:text-white"
                    >
                        {truncateHash(row.tx_hash, 8, 6)}
                        <ExternalLink className="h-3 w-3" />
                    </a>
                ) : (
                    <span className="text-xs text-white/40">—</span>
                );
            },
        },
        {
            key: "created_at",
            label: "Created",
            render: (row) => (
                <span className="text-xs text-white/60">
                    {formatDateTime(row.created_at)}
                </span>
            ),
        },
        {
            key: "actions",
            label: "Actions",
            render: (row) => (
                <div className="flex items-center gap-2">
                    <Link to={`/assets/${row.id}`}>
                        <GlassButton variant="secondary" size="sm">
                            Details
                        </GlassButton>
                    </Link>
                    {row.token_id && (
                        <Link to={`/verify?tokenId=${encodeURIComponent(row.token_id)}`}>
                            <GlassButton variant="ghost" size="sm" title="Verify on-chain">
                                <ShieldCheck className="h-3.5 w-3.5" />
                            </GlassButton>
                        </Link>
                    )}
                </div>
            ),
        },
    ];

    return (
        <PageTransition className="space-y-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="text-xs font-medium uppercase tracking-widest text-purple-300">
                        Asset Registry · Live PostgreSQL
                    </p>
                    <h1 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">
                        Digital <span className="violet-text-gradient">Assets</span>
                    </h1>
                </div>

                <div className="flex flex-wrap gap-2.5">
                    <Link to="/verify">
                        <GlassButton variant="secondary" size="sm">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Verify by Token ID
                        </GlassButton>
                    </Link>
                    {isIssuer && (
                        <Link to="/assets/new">
                            <GlassButton variant="primary" size="sm">
                                <Plus className="h-3.5 w-3.5" />
                                Register New Asset
                            </GlassButton>
                        </Link>
                    )}
                </div>
            </div>

            {!isAuthenticated ? (
                <GlassCard className="p-8 text-center">
                    <h2 className="font-display text-xl font-semibold text-white">
                        Sign In Required for Asset Management
                    </h2>
                    <p className="mx-auto mt-2 max-w-md text-sm text-white/65">
                        Asset listing is protected for authenticated Authorities. Anyone can
                        still verify an existing NFT publicly by Token ID.
                    </p>
                    <div className="mt-6 flex flex-wrap justify-center gap-3">
                        <Link to="/login">
                            <GlassButton variant="primary" size="md">
                                Sign In
                            </GlassButton>
                        </Link>
                        <Link to="/verify">
                            <GlassButton variant="secondary" size="md">
                                Public Verification
                            </GlassButton>
                        </Link>
                    </div>
                </GlassCard>
            ) : (
                <GlassCard className="p-5 sm:p-6">
                    <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                        <div className="relative w-full md:max-w-sm">
                            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-purple-300/60" />
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search title, UUID, token ID, or hash…"
                                className="glass-input w-full rounded-2xl py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-white/30"
                            />
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                            {STATUS_FILTERS.map((status) => (
                                <button
                                    key={status}
                                    type="button"
                                    onClick={() => {
                                        setStatusFilter(status);
                                        setPage(1);
                                    }}
                                    className={`rounded-full border px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide transition ${
                                        statusFilter === status
                                            ? "border-purple-300/50 bg-purple-600/40 text-white"
                                            : "border-purple-200/15 bg-white/[0.03] text-purple-100/65 hover:bg-white/[0.08] hover:text-white"
                                    }`}
                                >
                                    {status.replace(/_/g, " ")}
                                </button>
                            ))}
                        </div>
                    </div>

                    {error && (
                        <div
                            role="alert"
                            className="mb-4 rounded-2xl border border-rose-400/35 bg-rose-950/50 px-4 py-3 text-xs text-rose-200"
                        >
                            {error}
                        </div>
                    )}

                    {loading ? (
                        <LoadingScreen label="Loading assets from PostgreSQL…" />
                    ) : (
                        <>
                            <DataTable
                                columns={columns}
                                rows={items}
                                emptyTitle="No assets match your query"
                                emptyDescription="Adjust filters or register a new asset."
                            />

                            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-purple-100/70">
                                <span>
                                    Showing page {pagination.page} of {pagination.totalPages} (
                                    {pagination.total} total)
                                </span>
                                <div className="flex items-center gap-2">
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
                        </>
                    )}
                </GlassCard>
            )}
        </PageTransition>
    );
}

export function CreateAssetPage() {
    const navigate = useNavigate();
    const { notify } = useToast();
    const { upsertSessionAsset, recordActivity } = useSessionData();

    const [file, setFile] = useState(null);
    const [form, setForm] = useState({
        title: "",
        description: "",
        ownerName: "",
        walletAddress: "",
        expiryDate: "",
        idempotencyKey: "",
    });
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");

    const handleGenerateKey = () => {
        const key =
            typeof crypto !== "undefined" && crypto.randomUUID
                ? crypto.randomUUID()
                : `as-${Date.now()}`;
        setForm((prev) => ({ ...prev, idempotencyKey: key }));
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        if (!file) {
            setError("Please select a supported document file (PDF, JPG, PNG, DOC, DOCX).");
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            setError("File size must not exceed 10 MB.");
            return;
        }
        if (!form.title.trim()) {
            setError("Asset title is required.");
            return;
        }
        if (!isValidEthereumAddress(form.walletAddress.trim())) {
            setError("A valid 0x recipient wallet address is required.");
            return;
        }

        const fd = new FormData();
        fd.append("file", file);
        fd.append("title", form.title.trim());
        fd.append("walletAddress", form.walletAddress.trim());
        if (form.description.trim()) fd.append("description", form.description.trim());
        if (form.ownerName.trim()) fd.append("ownerName", form.ownerName.trim());
        if (form.expiryDate) fd.append("expiryDate", form.expiryDate);

        setSubmitting(true);
        try {
            const response = await createAssetApi(fd, form.idempotencyKey);
            const asset = response?.data?.asset || response?.data;

            if (asset?.id) {
                upsertSessionAsset(asset);
                recordActivity({
                    category: "asset",
                    action:
                        asset.status === "pending_mint"
                            ? "Asset submitted (confirmation pending)"
                            : "Asset minted on Sepolia",
                    target: asset.token_id ? `Token #${asset.token_id}` : asset.id,
                    status: asset.status || "active",
                });
            }

            notify({
                type: asset?.status === "pending_mint" ? "warning" : "success",
                title:
                    asset?.status === "pending_mint"
                        ? "Transaction Pending Confirmation"
                        : "Asset Minted Successfully",
                message: response?.message || "Asset processed by AssetShield API.",
            });

            if (asset?.id) {
                navigate(`/assets/${asset.id}`);
            } else {
                navigate("/assets");
            }
        } catch (err) {
            const parsed = extractApiError(err);
            setError(parsed.message);
            notify({
                type: "error",
                title: "Asset Registration Failed",
                message: parsed.message,
            });
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <PageTransition className="mx-auto max-w-3xl space-y-6">
            <div>
                <Link
                    to="/assets"
                    className="inline-flex items-center gap-1.5 text-xs text-purple-200/75 transition hover:text-white"
                >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Assets
                </Link>
                <h1 className="mt-3 font-display text-3xl font-bold text-white">
                    Register & Mint <span className="violet-text-gradient">Asset</span>
                </h1>
                <p className="mt-1.5 text-sm text-purple-100/65">
                    Documents are validated for file signature, hashed with SHA-256, pinned to
                    IPFS, and minted as Soulbound ERC-721 tokens by the backend.
                </p>
            </div>

            <GlassCard className="p-6 sm:p-8">
                {error && (
                    <div
                        role="alert"
                        className="mb-5 rounded-2xl border border-rose-400/35 bg-rose-950/50 px-4 py-3 text-xs text-rose-200"
                    >
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-5">
                    <div>
                        <label className="mb-2 block text-xs font-medium text-purple-100/80">
                            Document File (PDF, JPG, PNG, DOC, DOCX · max 10 MB)
                        </label>
                        <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-purple-300/30 bg-white/[0.03] px-6 py-8 text-center transition hover:border-purple-300/60 hover:bg-purple-500/[0.07]">
                            <UploadCloud className="h-8 w-8 text-purple-300" />
                            <p className="mt-2 text-sm font-medium text-white">
                                {file ? file.name : "Click to select asset document"}
                            </p>
                            <p className="mt-1 text-xs text-white/50">
                                {file
                                    ? `${(file.size / 1024).toFixed(1)} KB selected`
                                    : "File signature (magic bytes) is validated server-side before pinning"}
                            </p>
                            <input
                                type="file"
                                accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                                className="sr-only"
                                onChange={(e) => setFile(e.target.files?.[0] || null)}
                            />
                        </label>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                            <label
                                htmlFor="asset-title"
                                className="mb-1.5 block text-xs font-medium text-purple-100/80"
                            >
                                Asset Title *
                            </label>
                            <input
                                id="asset-title"
                                type="text"
                                required
                                value={form.title}
                                onChange={(e) => setForm({ ...form, title: e.target.value })}
                                placeholder="University Degree Certificate"
                                className="glass-input w-full rounded-2xl px-4 py-3 text-sm text-white placeholder:text-white/30"
                            />
                        </div>

                        <div>
                            <label
                                htmlFor="asset-owner"
                                className="mb-1.5 block text-xs font-medium text-purple-100/80"
                            >
                                Owner Name (optional)
                            </label>
                            <input
                                id="asset-owner"
                                type="text"
                                value={form.ownerName}
                                onChange={(e) =>
                                    setForm({ ...form, ownerName: e.target.value })
                                }
                                placeholder="Recipient full name"
                                className="glass-input w-full rounded-2xl px-4 py-3 text-sm text-white placeholder:text-white/30"
                            />
                        </div>
                    </div>

                    <div>
                        <label
                            htmlFor="asset-wallet"
                            className="mb-1.5 block text-xs font-medium text-purple-100/80"
                        >
                            Recipient Wallet Address *
                        </label>
                        <input
                            id="asset-wallet"
                            type="text"
                            required
                            value={form.walletAddress}
                            onChange={(e) =>
                                setForm({ ...form, walletAddress: e.target.value })
                            }
                            placeholder="0x…"
                            className="glass-input w-full rounded-2xl px-4 py-3 font-mono text-xs text-white placeholder:text-white/30"
                        />
                    </div>

                    <div>
                        <label
                            htmlFor="asset-desc"
                            className="mb-1.5 block text-xs font-medium text-purple-100/80"
                        >
                            Description (optional)
                        </label>
                        <textarea
                            id="asset-desc"
                            rows={3}
                            value={form.description}
                            onChange={(e) =>
                                setForm({ ...form, description: e.target.value })
                            }
                            placeholder="Short description stored in asset metadata…"
                            className="glass-input w-full rounded-2xl px-4 py-3 text-sm text-white placeholder:text-white/30"
                        />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                            <label
                                htmlFor="asset-expiry"
                                className="mb-1.5 block text-xs font-medium text-purple-100/80"
                            >
                                Expiry Date (optional)
                            </label>
                            <input
                                id="asset-expiry"
                                type="date"
                                value={form.expiryDate}
                                onChange={(e) =>
                                    setForm({ ...form, expiryDate: e.target.value })
                                }
                                className="glass-input w-full rounded-2xl px-4 py-3 text-sm text-white"
                            />
                        </div>

                        <div>
                            <label
                                htmlFor="asset-idem"
                                className="mb-1.5 block text-xs font-medium text-purple-100/80"
                            >
                                Idempotency Key (optional)
                            </label>
                            <div className="flex gap-2">
                                <input
                                    id="asset-idem"
                                    type="text"
                                    maxLength={200}
                                    value={form.idempotencyKey}
                                    onChange={(e) =>
                                        setForm({ ...form, idempotencyKey: e.target.value })
                                    }
                                    placeholder="Prevents duplicate retries"
                                    className="glass-input min-w-0 flex-1 rounded-2xl px-4 py-3 font-mono text-xs text-white placeholder:text-white/30"
                                />
                                <GlassButton
                                    variant="secondary"
                                    size="sm"
                                    onClick={handleGenerateKey}
                                    title="Generate UUID idempotency key"
                                >
                                    <KeyRound className="h-3.5 w-3.5" />
                                </GlassButton>
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap justify-end gap-3 pt-2">
                        <Link to="/assets">
                            <GlassButton variant="secondary" size="md">
                                Cancel
                            </GlassButton>
                        </Link>
                        <GlassButton
                            type="submit"
                            variant="primary"
                            size="lg"
                            loading={submitting}
                        >
                            <FileText className="h-4 w-4" />
                            Upload & Mint NFT
                        </GlassButton>
                    </div>
                </form>
            </GlassCard>
        </PageTransition>
    );
}

export function AssetDetailPage() {
    const { id } = useParams();
    const { notify } = useToast();
    const [detail, setDetail] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError("");

        getAssetByIdApi(id)
            .then((response) => {
                if (active) setDetail(response.data);
            })
            .catch((err) => {
                if (active) setError(extractApiError(err).message);
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        return () => {
            active = false;
        };
    }, [id]);

    const copy = async (value, label) => {
        try {
            await navigator.clipboard.writeText(value);
            notify({ type: "info", title: "Copied", message: `${label} copied.` });
        } catch {
            notify({
                type: "warning",
                title: "Copy failed",
                message: "Select and copy manually.",
            });
        }
    };

    if (loading) return <LoadingScreen label="Loading asset details…" />;

    if (error || !detail?.asset) {
        return (
            <PageTransition className="mx-auto max-w-2xl py-8">
                <GlassCard className="p-8 text-center">
                    <h1 className="font-display text-2xl font-bold text-white">
                        Unable to Load Asset
                    </h1>
                    <p className="mt-2 text-sm text-rose-200/90">
                        {error || "Asset not found."}
                    </p>
                    <div className="mt-6 flex justify-center gap-3">
                        <Link to="/assets">
                            <GlassButton variant="secondary" size="sm">
                                Back to Assets
                            </GlassButton>
                        </Link>
                    </div>
                </GlassCard>
            </PageTransition>
        );
    }

    const { asset, events = [], outbox = [] } = detail;
    const txUrl = getEtherscanTxUrl(asset.tx_hash);
    const metadataUrl = safeExternalUrl(asset.metadata_uri);

    return (
        <PageTransition className="mx-auto max-w-4xl space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <Link
                        to="/assets"
                        className="inline-flex items-center gap-1.5 text-xs text-purple-200/75 hover:text-white"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Back to Assets
                    </Link>
                    <h1 className="mt-2 font-display text-3xl font-bold text-white">
                        {asset.title}
                    </h1>
                </div>
                <StatusBadge status={asset.status} />
            </div>

            <GlassCard className="grid gap-4 p-6 sm:grid-cols-2">
                <div>
                    <p className="text-[11px] uppercase tracking-wider text-purple-200/60">
                        Asset UUID
                    </p>
                    <div className="mt-1 flex items-center gap-2">
                        <span className="break-all font-mono text-xs text-white">
                            {asset.id}
                        </span>
                        <button
                            type="button"
                            onClick={() => copy(asset.id, "Asset UUID")}
                            className="text-purple-300 hover:text-white"
                        >
                            <Copy className="h-3.5 w-3.5" />
                        </button>
                    </div>
                </div>

                <div>
                    <p className="text-[11px] uppercase tracking-wider text-purple-200/60">
                        Token ID
                    </p>
                    <p className="mt-1 font-mono text-sm text-purple-200">
                        {asset.token_id ? `#${asset.token_id}` : "Pending confirmation"}
                    </p>
                </div>

                <div className="sm:col-span-2">
                    <p className="text-[11px] uppercase tracking-wider text-purple-200/60">
                        Document SHA-256 Hash
                    </p>
                    <div className="mt-1 flex items-center gap-2">
                        <span className="break-all font-mono text-xs text-white/90">
                            {asset.document_hash || "—"}
                        </span>
                        {asset.document_hash && (
                            <button
                                type="button"
                                onClick={() => copy(asset.document_hash, "SHA-256 hash")}
                                className="text-purple-300 hover:text-white"
                            >
                                <Copy className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </div>
                </div>

                <div>
                    <p className="text-[11px] uppercase tracking-wider text-purple-200/60">
                        Mint Transaction
                    </p>
                    {txUrl ? (
                        <a
                            href={txUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1.5 font-mono text-xs text-purple-300 hover:text-white"
                        >
                            {truncateHash(asset.tx_hash, 12, 8)}
                            <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                    ) : (
                        <p className="mt-1 text-xs text-white/50">—</p>
                    )}
                </div>

                <div>
                    <p className="text-[11px] uppercase tracking-wider text-purple-200/60">
                        Metadata URI
                    </p>
                    {metadataUrl ? (
                        <a
                            href={metadataUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1.5 break-all text-xs text-purple-300 hover:text-white"
                        >
                            View IPFS Metadata
                            <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                    ) : (
                        <p className="mt-1 break-all font-mono text-xs text-white/70">
                            {asset.metadata_uri || "—"}
                        </p>
                    )}
                </div>

                <div>
                    <p className="text-[11px] uppercase tracking-wider text-purple-200/60">
                        Issued At
                    </p>
                    <p className="mt-1 text-xs text-white/85">
                        {formatDateTime(asset.issued_at)}
                    </p>
                </div>

                <div>
                    <p className="text-[11px] uppercase tracking-wider text-purple-200/60">
                        Expiry Date
                    </p>
                    <p className="mt-1 text-xs text-white/85">
                        {asset.expiry_date ? formatDateTime(asset.expiry_date) : "No expiry"}
                    </p>
                </div>
            </GlassCard>

            {outbox.length > 0 && (
                <GlassCard className="p-6">
                    <h2 className="mb-3 font-display text-lg font-semibold text-white">
                        Blockchain Outbox Jobs
                    </h2>
                    <DataTable
                        columns={[
                            {
                                key: "event_type",
                                label: "Type",
                                render: (row) => (
                                    <span className="font-mono text-xs text-purple-200">
                                        {row.event_type}
                                    </span>
                                ),
                            },
                            {
                                key: "status",
                                label: "Status",
                                render: (row) => <StatusBadge status={row.status} />,
                            },
                            { key: "attempts", label: "Attempts" },
                            {
                                key: "created_at",
                                label: "Created",
                                render: (row) => (
                                    <span className="text-xs text-white/65">
                                        {formatDateTime(row.created_at)}
                                    </span>
                                ),
                            },
                        ]}
                        rows={outbox}
                    />
                </GlassCard>
            )}

            <GlassCard className="p-6">
                <h2 className="mb-3 font-display text-lg font-semibold text-white">
                    Audit Event History
                </h2>
                <DataTable
                    columns={[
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
                            key: "performed_by",
                            label: "Actor",
                            render: (row) => (
                                <span className="font-mono text-[11px] text-white/65">
                                    {truncateHash(row.performed_by, 8, 4)}
                                </span>
                            ),
                        },
                    ]}
                    rows={events}
                    emptyTitle="No events recorded yet"
                />
            </GlassCard>

            {asset.token_id && (
                <div className="flex justify-end">
                    <Link to={`/verify?tokenId=${encodeURIComponent(asset.token_id)}`}>
                        <GlassButton variant="primary" size="md">
                            <ShieldCheck className="h-4 w-4" />
                            Run Public Verification
                        </GlassButton>
                    </Link>
                </div>
            )}
        </PageTransition>
    );
}
