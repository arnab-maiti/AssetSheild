import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
    ShieldCheck,
    ShieldX,
    ShieldAlert,
    Search,
    UploadCloud,
    ExternalLink,
    FileCheck2,
    Lock,
} from "lucide-react";
import { verifyDocumentApi, verifyTokenApi } from "../../api/client.js";
import { useSessionData } from "../../contexts/SessionDataContext.jsx";
import {
    GlassCard,
    GlassButton,
    StatusBadge,
} from "../../components/ui/GlassPrimitives.jsx";
import { PageTransition } from "../../components/ui/Feedback.jsx";
import {
    formatDateTime,
    getEtherscanAddressUrl,
    getEtherscanTxUrl,
    isValidTokenId,
    truncateAddress,
    truncateHash,
} from "../../utils/format.js";

function VerificationResultCard({ result, httpStatus }) {
    if (!result) return null;
    const data = result.data ?? {};
    const verified = Boolean(result.success && data.verified);
    const isUnavailable = httpStatus === 503 || data.revocation?.status === "unavailable";

    const Icon = verified ? ShieldCheck : isUnavailable ? ShieldAlert : ShieldX;
    const accent = verified
        ? "border-emerald-400/35 bg-emerald-950/30"
        : isUnavailable
          ? "border-amber-400/35 bg-amber-950/30"
          : "border-rose-400/35 bg-rose-950/30";
    const iconTone = verified
        ? "text-emerald-300 border-emerald-400/35 bg-emerald-500/15"
        : isUnavailable
          ? "text-amber-300 border-amber-400/35 bg-amber-500/15"
          : "text-rose-300 border-rose-400/35 bg-rose-500/15";

    const ownerUrl = getEtherscanAddressUrl(data.blockchain?.owner);
    const txUrl = getEtherscanTxUrl(data.blockchain?.tx_hash);

    return (
        <GlassCard className={`border p-6 sm:p-7 ${accent}`}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-4">
                    <span
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${iconTone}`}
                    >
                        <Icon className="h-6 w-6" />
                    </span>
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-display text-xl font-bold text-white">
                                {verified
                                    ? "Asset Verified"
                                    : isUnavailable
                                      ? "Verification Unavailable (Fail-Closed)"
                                      : "Verification Failed"}
                            </h2>
                            <StatusBadge
                                status={
                                    verified
                                        ? "verified"
                                        : isUnavailable
                                          ? "unavailable"
                                          : data.status || "failed"
                                }
                            />
                        </div>
                        <p className="mt-1.5 text-sm text-white/75">
                            {verified
                                ? "Database status, expiry, NFT ownership, metadata URI, and RevocationRegistry checks all passed."
                                : data.reason || result.message || "Asset could not be verified."}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-white/50">
                            HTTP {httpStatus}
                            {data.code ? ` · ${data.code}` : ""}
                        </p>
                    </div>
                </div>
            </div>

            {isUnavailable && (
                <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-amber-300/25 bg-black/30 px-4 py-3 text-xs text-amber-100/85">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                    <p>
                        AssetShield enforces <strong>fail-closed verification</strong>: when the
                        on-chain RevocationRegistry is undeployed, unconfigured, or unreachable,
                        assets are never marked verified.
                    </p>
                </div>
            )}

            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.token_id && (
                    <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5">
                        <p className="text-[10px] uppercase tracking-wider text-white/50">
                            Token ID
                        </p>
                        <p className="mt-1 font-mono text-sm text-purple-200">
                            #{data.token_id}
                        </p>
                    </div>
                )}

                {typeof data.document_match === "boolean" && (
                    <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5">
                        <p className="text-[10px] uppercase tracking-wider text-white/50">
                            SHA-256 Hash Match
                        </p>
                        <p
                            className={`mt-1 text-sm font-semibold ${
                                data.document_match ? "text-emerald-300" : "text-rose-300"
                            }`}
                        >
                            {data.document_match ? "Matched" : "Mismatch"}
                        </p>
                    </div>
                )}

                {data.revocation && (
                    <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5">
                        <p className="text-[10px] uppercase tracking-wider text-white/50">
                            Registry Check
                        </p>
                        <p className="mt-1 text-sm font-semibold text-white">
                            {data.revocation.checked
                                ? data.revocation.revoked
                                    ? "Revoked On-Chain"
                                    : "Not Revoked"
                                : "Unavailable"}
                        </p>
                    </div>
                )}

                {data.asset?.title && (
                    <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5">
                        <p className="text-[10px] uppercase tracking-wider text-white/50">
                            Title
                        </p>
                        <p className="mt-1 text-sm text-white">{data.asset.title}</p>
                    </div>
                )}

                {data.blockchain?.owner && (
                    <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5">
                        <p className="text-[10px] uppercase tracking-wider text-white/50">
                            NFT Owner
                        </p>
                        {ownerUrl ? (
                            <a
                                href={ownerUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-purple-300 hover:text-white"
                            >
                                {truncateAddress(data.blockchain.owner, 8, 6)}
                                <ExternalLink className="h-3 w-3" />
                            </a>
                        ) : (
                            <p className="mt-1 font-mono text-xs text-white">
                                {truncateAddress(data.blockchain.owner, 8, 6)}
                            </p>
                        )}
                    </div>
                )}

                {data.blockchain?.tx_hash && (
                    <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5">
                        <p className="text-[10px] uppercase tracking-wider text-white/50">
                            Mint Tx
                        </p>
                        {txUrl ? (
                            <a
                                href={txUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-purple-300 hover:text-white"
                            >
                                {truncateHash(data.blockchain.tx_hash, 8, 6)}
                                <ExternalLink className="h-3 w-3" />
                            </a>
                        ) : (
                            <p className="mt-1 font-mono text-xs text-white">
                                {truncateHash(data.blockchain.tx_hash, 8, 6)}
                            </p>
                        )}
                    </div>
                )}

                {data.asset?.expiry_date && (
                    <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5">
                        <p className="text-[10px] uppercase tracking-wider text-white/50">
                            Expiry Date
                        </p>
                        <p className="mt-1 text-xs text-white/90">
                            {formatDateTime(data.asset.expiry_date)}
                        </p>
                    </div>
                )}

                {data.revocation?.evidence_hash && (
                    <div className="rounded-2xl border border-white/10 bg-black/25 p-3.5 sm:col-span-2">
                        <p className="text-[10px] uppercase tracking-wider text-white/50">
                            On-Chain Evidence Hash
                        </p>
                        <p className="mt-1 break-all font-mono text-[11px] text-rose-200">
                            {data.revocation.evidence_hash}
                        </p>
                    </div>
                )}
            </div>
        </GlassCard>
    );
}

export function VerifyTokenPage() {
    const [params] = useSearchParams();
    const { recordActivity } = useSessionData();
    const [tokenId, setTokenId] = useState(params.get("tokenId") || "");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [outcome, setOutcome] = useState(null);

    const handleVerify = async (event) => {
        event.preventDefault();
        setError("");
        setOutcome(null);

        if (!isValidTokenId(tokenId)) {
            setError("Enter a valid positive integer NFT token ID.");
            return;
        }

        setLoading(true);
        try {
            const res = await verifyTokenApi(tokenId.trim());
            setOutcome(res);
            recordActivity({
                category: "verification",
                action: `Verified Token #${tokenId.trim()}`,
                target: `Token #${tokenId.trim()}`,
                status: res.body?.success
                    ? "verified"
                    : res.status === 503
                      ? "unavailable"
                      : res.body?.data?.status || "failed",
            });
        } catch {
            setError("Could not reach the backend API. Ensure the server is running.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <PageTransition className="mx-auto max-w-4xl space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="text-xs font-medium uppercase tracking-widest text-purple-300">
                        Public · Read-Only · No Wallet Required
                    </p>
                    <h1 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">
                        Verify <span className="violet-text-gradient">Asset Token</span>
                    </h1>
                </div>
                <Link to="/verify/document">
                    <GlassButton variant="secondary" size="sm">
                        <FileCheck2 className="h-3.5 w-3.5" />
                        Verify Document File
                    </GlassButton>
                </Link>
            </div>

            <GlassCard className="p-6 sm:p-8">
                <form
                    onSubmit={handleVerify}
                    className="flex flex-col gap-3 sm:flex-row sm:items-center"
                >
                    <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-purple-300/60" />
                        <input
                            type="text"
                            inputMode="numeric"
                            value={tokenId}
                            onChange={(e) => setTokenId(e.target.value)}
                            placeholder="Enter NFT Token ID (e.g., 1, 2, 10)"
                            className="glass-input w-full rounded-2xl py-3.5 pl-11 pr-4 font-mono text-sm text-white placeholder:text-white/30"
                        />
                    </div>
                    <GlassButton type="submit" variant="primary" size="lg" loading={loading}>
                        <ShieldCheck className="h-4 w-4" />
                        Verify On-Chain
                    </GlassButton>
                </form>

                {error && (
                    <div
                        role="alert"
                        className="mt-4 rounded-2xl border border-rose-400/35 bg-rose-950/50 px-4 py-3 text-xs text-rose-200"
                    >
                        {error}
                    </div>
                )}
            </GlassCard>

            {outcome && (
                <VerificationResultCard result={outcome.body} httpStatus={outcome.status} />
            )}
        </PageTransition>
    );
}

export function VerifyDocumentPage() {
    const { recordActivity } = useSessionData();
    const [tokenId, setTokenId] = useState("");
    const [file, setFile] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [outcome, setOutcome] = useState(null);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");
        setOutcome(null);

        if (!isValidTokenId(tokenId)) {
            setError("Enter a valid positive integer NFT token ID.");
            return;
        }
        if (!file) {
            setError("Please attach a document file to compare its SHA-256 hash.");
            return;
        }

        setLoading(true);
        try {
            const res = await verifyDocumentApi(tokenId.trim(), file);
            setOutcome(res);
            recordActivity({
                category: "verification",
                action: `Document check for Token #${tokenId.trim()}`,
                target: file.name,
                status: res.body?.success
                    ? "verified"
                    : res.status === 503
                      ? "unavailable"
                      : res.body?.data?.status || "failed",
            });
        } catch {
            setError("Could not reach the backend API. Ensure the server is running.");
        } finally {
            setLoading(false);
        }
    };

    return (
        <PageTransition className="mx-auto max-w-4xl space-y-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="text-xs font-medium uppercase tracking-widest text-purple-300">
                        SHA-256 Integrity + Full Status Check
                    </p>
                    <h1 className="mt-1 font-display text-3xl font-bold text-white sm:text-4xl">
                        Verify <span className="violet-text-gradient">Document</span>
                    </h1>
                </div>
                <Link to="/verify">
                    <GlassButton variant="secondary" size="sm">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Verify by Token ID
                    </GlassButton>
                </Link>
            </div>

            <GlassCard className="p-6 sm:p-8">
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label
                            htmlFor="verify-doc-token"
                            className="mb-1.5 block text-xs font-medium text-purple-100/80"
                        >
                            NFT Token ID
                        </label>
                        <input
                            id="verify-doc-token"
                            type="text"
                            inputMode="numeric"
                            value={tokenId}
                            onChange={(e) => setTokenId(e.target.value)}
                            placeholder="Enter Token ID (e.g., 1)"
                            className="glass-input w-full rounded-2xl px-4 py-3 font-mono text-sm text-white placeholder:text-white/30"
                        />
                    </div>

                    <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-purple-300/30 bg-white/[0.03] px-6 py-8 text-center transition hover:border-purple-300/60 hover:bg-purple-500/[0.07]">
                        <UploadCloud className="h-8 w-8 text-purple-300" />
                        <p className="mt-2 text-sm font-medium text-white">
                            {file ? file.name : "Select document to verify"}
                        </p>
                        <p className="mt-1 text-xs text-white/50">
                            A matching hash never overrides revoked, expired, suspended, or
                            fraudulent database status.
                        </p>
                        <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                            className="sr-only"
                            onChange={(e) => setFile(e.target.files?.[0] || null)}
                        />
                    </label>

                    <div className="flex justify-end">
                        <GlassButton type="submit" variant="primary" size="lg" loading={loading}>
                            <FileCheck2 className="h-4 w-4" />
                            Verify Document & Status
                        </GlassButton>
                    </div>
                </form>

                {error && (
                    <div
                        role="alert"
                        className="mt-4 rounded-2xl border border-rose-400/35 bg-rose-950/50 px-4 py-3 text-xs text-rose-200"
                    >
                        {error}
                    </div>
                )}
            </GlassCard>

            {outcome && (
                <VerificationResultCard result={outcome.body} httpStatus={outcome.status} />
            )}
        </PageTransition>
    );
}
