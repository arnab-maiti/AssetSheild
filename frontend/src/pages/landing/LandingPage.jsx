import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import {
    ArrowRight,
    Boxes,
    ShieldCheck,
    Ban,
    BarChart3,
    Sparkles,
    Lock,
    FileCheck2,
    Database,
    Zap,
    Layers,
} from "lucide-react";
import { GlassCard, GlassButton } from "../../components/ui/GlassPrimitives.jsx";
import { PageTransition } from "../../components/ui/Feedback.jsx";
import { useSessionData } from "../../contexts/SessionDataContext.jsx";
import { KNOWN_CONTRACTS, truncateAddress } from "../../utils/format.js";

const ThreeBackground = lazy(() =>
    import("../../components/three/ThreeBackground.jsx").then((m) => ({
        default: m.ThreeBackground,
    }))
);

const FEATURES = [
    {
        title: "NFT Minting",
        desc: "Turn real-world assets into soulbound, verifiable ERC-721 tokens.",
        icon: Boxes,
        to: "/assets",
    },
    {
        title: "Instant Verification",
        desc: "Verify token ownership, metadata URI, and revocation state on-chain.",
        icon: ShieldCheck,
        to: "/verify",
    },
    {
        title: "Revocation Control",
        desc: "Irreversible admin revocation queued atomically via Postgres outbox.",
        icon: Ban,
        to: "/revocation",
    },
    {
        title: "Transparent Records",
        desc: "Cryptographic SHA-256 fingerprints paired with immutable audit events.",
        icon: BarChart3,
        to: "/analytics",
    },
];

const WORKFLOW_STEPS = [
    {
        step: "01",
        title: "Register & Fingerprint",
        desc: "Authorized issuers upload PDF, image, or Office records. AssetShield validates magic bytes and computes a SHA-256 hash.",
        icon: FileCheck2,
    },
    {
        step: "02",
        title: "Pin to IPFS & Mint",
        desc: "Files and metadata are pinned to IPFS via Pinata and minted as non-transferable Soulbound NFTs on Sepolia.",
        icon: Layers,
    },
    {
        step: "03",
        title: "Fail-Closed Verification",
        desc: "Public callers verify DB status, expiry, NFT owner, and RevocationRegistry state without ever exposing a private key.",
        icon: Lock,
    },
    {
        step: "04",
        title: "Atomic Revocation Queue",
        desc: "Admins trigger irreversible revocation with a 32-byte evidence hash. Status updates and outbox events commit together.",
        icon: Database,
    },
];

export function LandingPage() {
    const { health } = useSessionData();

    return (
        <PageTransition>
            {/* Hero Section */}
            <section className="relative mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 lg:pb-20 lg:pt-12">
                <div className="grid items-center gap-8 lg:grid-cols-12">
                    {/* Left Copy */}
                    <div className="relative z-10 lg:col-span-5">
                        <motion.div
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.45 }}
                            className="inline-flex items-center gap-2 rounded-full border border-purple-300/25 bg-purple-500/10 px-3.5 py-1.5 text-xs font-medium text-purple-200 backdrop-blur-xl"
                        >
                            <span className="h-2 w-2 rounded-full bg-purple-400 shadow-[0_0_10px_#c084fc]" />
                            Web3 · RWA · Secure
                        </motion.div>

                        <motion.h1
                            initial={{ opacity: 0, y: 16 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.55, delay: 0.08 }}
                            className="mt-6 font-display text-5xl font-bold leading-[1.04] tracking-tight sm:text-6xl"
                        >
                            <span className="text-white">Asset</span>
                            <span className="violet-text-gradient">Shield</span>
                        </motion.h1>

                        <motion.p
                            initial={{ opacity: 0, y: 16 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.55, delay: 0.16 }}
                            className="mt-4 font-display text-2xl font-semibold leading-snug text-white sm:text-3xl"
                        >
                            Secure Real-World Assets on{" "}
                            <span className="violet-text-gradient">Blockchain</span>
                        </motion.p>

                        <motion.p
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.55, delay: 0.24 }}
                            className="mt-4 max-w-md text-sm leading-relaxed text-purple-100/70 sm:text-base"
                        >
                            Mint, verify, and protect your real-world digital assets with
                            fail-closed on-chain verification, SHA-256 document proofs, and
                            transactional revocation security.
                        </motion.p>

                        <motion.div
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.55, delay: 0.32 }}
                            className="mt-8 flex flex-wrap items-center gap-3.5"
                        >
                            <Link to="/assets">
                                <GlassButton variant="primary" size="lg">
                                    Explore Assets
                                    <ArrowRight className="h-4 w-4" />
                                </GlassButton>
                            </Link>
                            <Link to="/verify">
                                <GlassButton variant="secondary" size="lg">
                                    <ShieldCheck className="h-4 w-4 text-purple-300" />
                                    Verify Asset
                                </GlassButton>
                            </Link>
                        </motion.div>
                    </div>

                    {/* Center Live 3D Holographic Shield */}
                    <div className="relative h-[380px] sm:h-[460px] lg:col-span-5 lg:h-[520px]">
                        <div
                            aria-hidden="true"
                            className="absolute inset-0 m-auto h-72 w-72 rounded-full bg-violet-600/25 blur-[96px]"
                        />
                        <Suspense
                            fallback={
                                <div className="flex h-full items-center justify-center">
                                    <div className="h-24 w-24 animate-pulse rounded-full bg-purple-500/20 blur-xl" />
                                </div>
                            }
                        >
                            <ThreeBackground variant="hero" className="h-full w-full" />
                        </Suspense>
                    </div>

                    {/* Right Floating Status / Metadata Stack (Honest, no fabricated counts) */}
                    <div className="relative z-10 grid grid-cols-1 gap-3.5 sm:grid-cols-3 lg:col-span-2 lg:grid-cols-1">
                        <GlassCard hover className="p-4">
                            <div className="flex items-center gap-3 lg:flex-col lg:items-start lg:gap-2">
                                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-300/30 bg-purple-500/15 text-purple-200">
                                    <Sparkles className="h-4 w-4" />
                                </span>
                                <div>
                                    <p className="font-display text-lg font-bold text-white">
                                        {health.loading
                                            ? "…"
                                            : health.online
                                              ? "Online"
                                              : "Offline"}
                                    </p>
                                    <p className="text-[11px] text-purple-100/60">
                                        Backend API Status
                                    </p>
                                </div>
                            </div>
                        </GlassCard>

                        <GlassCard hover className="p-4">
                            <div className="flex items-center gap-3 lg:flex-col lg:items-start lg:gap-2">
                                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-300/30 bg-emerald-500/15 text-emerald-200">
                                    <ShieldCheck className="h-4 w-4" />
                                </span>
                                <div>
                                    <p className="font-display text-lg font-bold text-white">
                                        Fail-Closed
                                    </p>
                                    <p className="text-[11px] text-purple-100/60">
                                        Registry-Gated Checks
                                    </p>
                                </div>
                            </div>
                        </GlassCard>

                        <GlassCard hover className="p-4">
                            <div className="flex items-center gap-3 lg:flex-col lg:items-start lg:gap-2">
                                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-fuchsia-300/30 bg-fuchsia-500/15 text-fuchsia-200">
                                    <Zap className="h-4 w-4" />
                                </span>
                                <div>
                                    <p className="font-display text-lg font-bold text-white">
                                        {KNOWN_CONTRACTS.network}
                                    </p>
                                    <p className="text-[11px] text-purple-100/60">
                                        Chain ID {KNOWN_CONTRACTS.chainId}
                                    </p>
                                </div>
                            </div>
                        </GlassCard>
                    </div>
                </div>

                {/* 4-Column Feature Row */}
                <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {FEATURES.map((feat, idx) => {
                        const Icon = feat.icon;
                        return (
                            <motion.div
                                key={feat.title}
                                initial={{ opacity: 0, y: 18 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.4, delay: 0.1 + idx * 0.06 }}
                            >
                                <Link to={feat.to} className="block h-full">
                                    <GlassCard
                                        hover
                                        className="flex h-full items-center gap-4 p-5"
                                    >
                                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-purple-300/35 bg-gradient-to-br from-violet-600/45 to-fuchsia-600/25 text-purple-100 shadow-[0_0_20px_rgba(139,92,246,0.3)]">
                                            <Icon className="h-5 w-5" />
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <h3 className="text-sm font-semibold text-white">
                                                {feat.title}
                                            </h3>
                                            <p className="mt-0.5 text-xs leading-relaxed text-purple-100/65">
                                                {feat.desc}
                                            </p>
                                        </div>
                                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-purple-200/15 bg-white/[0.04] text-purple-200">
                                            <ArrowRight className="h-3.5 w-3.5" />
                                        </span>
                                    </GlassCard>
                                </Link>
                            </motion.div>
                        );
                    })}
                </div>
            </section>

            {/* How AssetShield Works */}
            <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
                <div className="mb-10 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                        <span className="inline-flex rounded-full border border-purple-300/20 bg-purple-500/10 px-3 py-1 text-[11px] font-medium uppercase tracking-wider text-purple-200">
                            Architecture
                        </span>
                        <h2 className="mt-3 font-display text-3xl font-bold text-white sm:text-4xl">
                            Bridging Real Assets with{" "}
                            <span className="violet-text-gradient">Blockchain Trust</span>
                        </h2>
                    </div>
                    <p className="max-w-md text-sm text-purple-100/65">
                        Deployed Asset NFT contract:{" "}
                        <span className="font-mono text-xs text-purple-200">
                            {truncateAddress(KNOWN_CONTRACTS.assetNft, 8, 6)}
                        </span>{" "}
                        ({KNOWN_CONTRACTS.network})
                    </p>
                </div>

                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
                    {WORKFLOW_STEPS.map((item) => {
                        const Icon = item.icon;
                        return (
                            <GlassCard key={item.step} hover className="p-6">
                                <div className="flex items-center justify-between">
                                    <span className="font-mono text-xs font-semibold text-purple-300/80">
                                        STEP {item.step}
                                    </span>
                                    <Icon className="h-5 w-5 text-purple-300" />
                                </div>
                                <h3 className="mt-4 font-display text-lg font-semibold text-white">
                                    {item.title}
                                </h3>
                                <p className="mt-2 text-xs leading-relaxed text-purple-100/65">
                                    {item.desc}
                                </p>
                            </GlassCard>
                        );
                    })}
                </div>

                {/* Security Banner */}
                <GlassCard className="mt-10 flex flex-col items-start justify-between gap-6 p-7 sm:flex-row sm:items-center sm:p-9">
                    <div className="max-w-2xl">
                        <span className="text-[11px] font-semibold uppercase tracking-widest text-purple-300">
                            Our Mission
                        </span>
                        <h3 className="mt-2 font-display text-2xl font-bold text-white">
                            Zero Blind Trust. Every Claim Verified.
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-purple-100/70">
                            Public verification never requires a wallet private key, and an
                            unavailable RevocationRegistry never produces a false-positive
                            verified badge. Document hash matching alone can never override
                            revoked, expired, suspended, or fraudulent status.
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-3">
                        <Link to="/verify/document">
                            <GlassButton variant="primary" size="md">
                                Verify Document
                                <ArrowRight className="h-4 w-4" />
                            </GlassButton>
                        </Link>
                        <Link to="/login">
                            <GlassButton variant="secondary" size="md">
                                Authority Portal
                            </GlassButton>
                        </Link>
                    </div>
                </GlassCard>
            </section>
        </PageTransition>
    );
}
