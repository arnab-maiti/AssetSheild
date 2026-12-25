import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
    Shield,
    LayoutDashboard,
    Boxes,
    ShieldCheck,
    Ban,
    BarChart3,
    Menu,
    X,
    LogOut,
    LogIn,
    UserCheck,
    Activity,
} from "lucide-react";
import { useAuth } from "../../contexts/AuthContext.jsx";
import { useSessionData } from "../../contexts/SessionDataContext.jsx";
import { GlassButton } from "../ui/GlassPrimitives.jsx";

export function BrandLogo() {
    return (
        <Link to="/" className="group flex items-center gap-2.5 focus:outline-none">
            <span className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-purple-300/35 bg-gradient-to-br from-violet-600/80 via-purple-700/70 to-fuchsia-700/60 shadow-[0_0_22px_rgba(139,92,246,0.5)] transition group-hover:scale-105">
                <Shield className="h-5 w-5 text-white" strokeWidth={2.2} />
            </span>
            <span className="font-display text-lg font-bold tracking-tight">
                <span className="text-white">Asset</span>
                <span className="violet-text-gradient">Shield</span>
            </span>
        </Link>
    );
}

export function GlassNavbar() {
    const { isAuthenticated, user, isAdmin, logout } = useAuth();
    const { health } = useSessionData();
    const navigate = useNavigate();
    const [mobileOpen, setMobileOpen] = useState(false);

    const navItems = [
        { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, auth: true },
        { to: "/assets", label: "Assets", icon: Boxes, auth: false },
        { to: "/verify", label: "Verify", icon: ShieldCheck, auth: false },
        ...(isAdmin
            ? [{ to: "/revocation", label: "Revocation", icon: Ban, auth: true }]
            : []),
        { to: "/analytics", label: "Analytics", icon: BarChart3, auth: true },
    ];

    const handleLogout = () => {
        logout();
        setMobileOpen(false);
        navigate("/");
    };

    const linkClass = ({ isActive }) =>
        `flex items-center gap-2 rounded-2xl px-3.5 py-2 text-xs font-medium transition-all duration-200 whitespace-nowrap ${
            isActive
                ? "bg-gradient-to-r from-violet-600/85 to-purple-600/85 text-white border border-purple-300/40 shadow-[0_0_22px_rgba(139,92,246,0.5)]"
                : "text-purple-100/75 border border-transparent hover:bg-white/[0.07] hover:text-white"
        }`;

    return (
        <header className="sticky top-0 z-50 px-4 pt-4 sm:px-6">
            <div className="glass-nav mx-auto flex max-w-7xl items-center justify-between gap-4 rounded-3xl px-4 py-2.5 sm:px-5">
                <BrandLogo />

                <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
                    {navItems.map((item) => {
                        const Icon = item.icon;
                        return (
                            <NavLink key={item.to} to={item.to} className={linkClass}>
                                <Icon className="h-3.5 w-3.5" />
                                {item.label}
                            </NavLink>
                        );
                    })}
                </nav>

                <div className="hidden items-center gap-2.5 lg:flex">
                    <span
                        title={`Backend API: ${health.status}`}
                        className="inline-flex items-center gap-1.5 rounded-full border border-purple-200/15 bg-white/[0.04] px-3 py-1.5 text-[11px] font-medium text-purple-100/80"
                    >
                        <Activity
                            className={`h-3 w-3 ${
                                health.loading
                                    ? "animate-pulse text-purple-300"
                                    : health.online
                                      ? "text-emerald-400"
                                      : "text-rose-400"
                            }`}
                        />
                        {health.loading ? "API…" : health.online ? "API Online" : "API Offline"}
                    </span>

                    {isAuthenticated ? (
                        <div className="flex items-center gap-2">
                            {isAdmin && (
                                <Link
                                    to="/admin/issuers"
                                    title="Issuer approvals"
                                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-200/15 bg-white/[0.05] text-purple-200 transition hover:border-purple-300/40 hover:bg-white/[0.1] hover:text-white"
                                >
                                    <UserCheck className="h-4 w-4" />
                                </Link>
                            )}
                            <div className="flex items-center gap-2 rounded-2xl border border-purple-200/15 bg-white/[0.05] px-3 py-1.5">
                                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-[11px] font-bold text-white">
                                    {(user?.name || "U").charAt(0).toUpperCase()}
                                </span>
                                <div className="leading-tight">
                                    <p className="max-w-[110px] truncate text-xs font-medium text-white">
                                        {user?.name}
                                    </p>
                                    <p className="text-[10px] uppercase tracking-wider text-purple-300/80">
                                        {user?.role}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={handleLogout}
                                aria-label="Sign out"
                                className="flex h-9 w-9 items-center justify-center rounded-xl border border-purple-200/15 bg-white/[0.05] text-purple-200 transition hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-200"
                            >
                                <LogOut className="h-4 w-4" />
                            </button>
                        </div>
                    ) : (
                        <div className="flex items-center gap-2">
                            <Link to="/login">
                                <GlassButton variant="secondary" size="sm">
                                    <LogIn className="h-3.5 w-3.5" />
                                    Sign In
                                </GlassButton>
                            </Link>
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    aria-label="Toggle navigation menu"
                    onClick={() => setMobileOpen((v) => !v)}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-purple-200/20 bg-white/[0.05] text-white lg:hidden"
                >
                    {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                </button>
            </div>

            <AnimatePresence>
                {mobileOpen && (
                    <motion.div
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.18 }}
                        className="glass-panel mx-auto mt-2 max-w-7xl rounded-3xl p-4 lg:hidden"
                    >
                        <nav className="flex flex-col gap-1.5" aria-label="Mobile">
                            {navItems.map((item) => {
                                const Icon = item.icon;
                                return (
                                    <NavLink
                                        key={item.to}
                                        to={item.to}
                                        onClick={() => setMobileOpen(false)}
                                        className={linkClass}
                                    >
                                        <Icon className="h-4 w-4" />
                                        {item.label}
                                    </NavLink>
                                );
                            })}
                            {isAdmin && (
                                <NavLink
                                    to="/admin/issuers"
                                    onClick={() => setMobileOpen(false)}
                                    className={linkClass}
                                >
                                    <UserCheck className="h-4 w-4" />
                                    Issuer Approvals
                                </NavLink>
                            )}
                        </nav>

                        <div className="mt-4 border-t border-purple-200/12 pt-3">
                            {isAuthenticated ? (
                                <div className="flex items-center justify-between gap-3">
                                    <div>
                                        <p className="text-sm font-medium text-white">
                                            {user?.name}
                                        </p>
                                        <p className="text-[11px] uppercase tracking-wider text-purple-300">
                                            {user?.role}
                                        </p>
                                    </div>
                                    <GlassButton
                                        variant="secondary"
                                        size="sm"
                                        onClick={handleLogout}
                                    >
                                        <LogOut className="h-3.5 w-3.5" />
                                        Sign Out
                                    </GlassButton>
                                </div>
                            ) : (
                                <div className="flex gap-2">
                                    <Link
                                        to="/login"
                                        className="flex-1"
                                        onClick={() => setMobileOpen(false)}
                                    >
                                        <GlassButton variant="primary" size="sm" className="w-full">
                                            Sign In
                                        </GlassButton>
                                    </Link>
                                    <Link
                                        to="/register"
                                        className="flex-1"
                                        onClick={() => setMobileOpen(false)}
                                    >
                                        <GlassButton variant="secondary" size="sm" className="w-full">
                                            Register Issuer
                                        </GlassButton>
                                    </Link>
                                </div>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </header>
    );
}

export function Footer() {
    return (
        <footer className="relative z-10 mt-20 border-t border-purple-200/10 bg-black/30 backdrop-blur-xl">
            <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-10 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2">
                    <BrandLogo />
                    <p className="max-w-md text-xs leading-relaxed text-white/55">
                        Fail-closed Web3 real-world asset verification built on Solidity,
                        OpenZeppelin 5, ethers.js v6, and PostgreSQL transactional outbox.
                    </p>
                </div>

                <div className="flex flex-wrap gap-6 text-xs text-purple-100/70">
                    <Link to="/verify" className="transition hover:text-white">
                        Verify Token
                    </Link>
                    <Link to="/verify/document" className="transition hover:text-white">
                        Verify Document
                    </Link>
                    <Link to="/assets" className="transition hover:text-white">
                        Assets
                    </Link>
                    <Link to="/login" className="transition hover:text-white">
                        Portal Sign In
                    </Link>
                </div>
            </div>
        </footer>
    );
}
