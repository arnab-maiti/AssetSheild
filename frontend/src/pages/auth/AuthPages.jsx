import { useCallback, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Lock, Mail, User, Wallet, ArrowRight, ShieldCheck } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext.jsx";
import { useToast } from "../../contexts/ToastContext.jsx";
import { extractApiError, isValidEthereumAddress } from "../../utils/format.js";
import { GlassCard, GlassButton } from "../../components/ui/GlassPrimitives.jsx";
import { PageTransition } from "../../components/ui/Feedback.jsx";
import { GoogleSignInButton } from "../../components/auth/GoogleSignInButton.jsx";

export function LoginPage() {
    const { login, loginWithGoogle } = useAuth();
    const { notify } = useToast();
    const navigate = useNavigate();
    const location = useLocation();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [infoMessage, setInfoMessage] = useState("");

    const redirectTo = location.state?.from || "/dashboard";

    const handleGoogleCredential = useCallback(
        async (credential) => {
            setError("");
            setInfoMessage("");
            setSubmitting(true);
            try {
                const outcome = await loginWithGoogle(credential);
                if (outcome.authenticated) {
                    notify({
                        type: "success",
                        title: "Google Sign-In Successful",
                        message: `Signed in as ${outcome.user.name} (${outcome.user.role}).`,
                    });
                    navigate(redirectTo, { replace: true });
                    return;
                }

                const message =
                    outcome.body?.message ||
                    "Google Sign-In could not complete.";
                if (outcome.status === 202) {
                    setInfoMessage(message);
                } else {
                    setError(message);
                }
            } catch (err) {
                setError(extractApiError(err).message);
            } finally {
                setSubmitting(false);
            }
        },
        [loginWithGoogle, navigate, notify, redirectTo]
    );

    const handleGoogleError = useCallback((message) => {
        setError(message);
    }, []);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        if (!email.trim() || !password) {
            setError("Email and password are required.");
            return;
        }

        setSubmitting(true);
        try {
            const user = await login({ email: email.trim(), password });
            notify({
                type: "success",
                title: "Authenticated",
                message: `Signed in as ${user.name} (${user.role}).`,
            });
            navigate(redirectTo, { replace: true });
        } catch (err) {
            const parsed = extractApiError(err);
            setError(parsed.message);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <PageTransition className="flex min-h-[72vh] items-center justify-center py-8">
            <GlassCard className="w-full max-w-md p-7 sm:p-9">
                <div className="mb-7 text-center">
                    <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-purple-300/35 bg-gradient-to-br from-violet-600/60 to-fuchsia-600/40 shadow-[0_0_28px_rgba(139,92,246,0.45)]">
                        <ShieldCheck className="h-6 w-6 text-white" />
                    </span>
                    <h1 className="mt-4 font-display text-2xl font-bold text-white">
                        Authority Portal
                    </h1>
                    <p className="mt-1.5 text-sm text-purple-100/65">
                        Sign in with your approved Issuer or Admin account.
                    </p>
                </div>

                {infoMessage && (
                    <div
                        role="status"
                        className="mb-5 rounded-2xl border border-violet-400/35 bg-violet-950/50 px-4 py-3 text-xs text-violet-100"
                    >
                        {infoMessage}
                    </div>
                )}

                {error && (
                    <div
                        role="alert"
                        className="mb-5 rounded-2xl border border-rose-400/35 bg-rose-950/50 px-4 py-3 text-xs text-rose-200"
                    >
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label
                            htmlFor="login-email"
                            className="mb-1.5 block text-xs font-medium text-purple-100/80"
                        >
                            Email Address
                        </label>
                        <div className="relative">
                            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-purple-300/60" />
                            <input
                                id="login-email"
                                type="email"
                                autoComplete="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="authority@example.com"
                                className="glass-input w-full rounded-2xl py-3 pl-10 pr-4 text-sm text-white placeholder:text-white/30"
                            />
                        </div>
                    </div>

                    <div>
                        <label
                            htmlFor="login-password"
                            className="mb-1.5 block text-xs font-medium text-purple-100/80"
                        >
                            Password
                        </label>
                        <div className="relative">
                            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-purple-300/60" />
                            <input
                                id="login-password"
                                type="password"
                                autoComplete="current-password"
                                required
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="••••••••••••"
                                className="glass-input w-full rounded-2xl py-3 pl-10 pr-4 text-sm text-white placeholder:text-white/30"
                            />
                        </div>
                    </div>

                    <GlassButton
                        type="submit"
                        variant="primary"
                        size="lg"
                        loading={submitting}
                        className="mt-2 w-full"
                    >
                        Sign In
                        <ArrowRight className="h-4 w-4" />
                    </GlassButton>
                </form>

                <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-wider text-white/35">
                    <span className="h-px flex-1 bg-purple-200/15" />
                    or
                    <span className="h-px flex-1 bg-purple-200/15" />
                </div>

                <GoogleSignInButton
                    onCredential={handleGoogleCredential}
                    onError={handleGoogleError}
                    disabled={submitting}
                />

                <p className="mt-6 text-center text-xs text-purple-100/60">
                    Need an Issuer account?{" "}
                    <Link
                        to="/register"
                        className="font-medium text-purple-300 transition hover:text-white"
                    >
                        Request Registration
                    </Link>
                </p>
            </GlassCard>
        </PageTransition>
    );
}

export function RegisterPage() {
    const { register } = useAuth();
    const { notify } = useToast();
    const [form, setForm] = useState({
        name: "",
        email: "",
        password: "",
        walletAddress: "",
    });
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [successData, setSuccessData] = useState(null);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        if (!form.name.trim() || !form.email.trim()) {
            setError("Name and email are required.");
            return;
        }
        if (form.password.length < 8 || form.password.length > 72) {
            setError("Password must be between 8 and 72 characters.");
            return;
        }
        if (
            form.walletAddress.trim() &&
            !isValidEthereumAddress(form.walletAddress.trim())
        ) {
            setError("Wallet address must be a valid 0x Ethereum address.");
            return;
        }

        setSubmitting(true);
        try {
            const response = await register(form);
            setSuccessData(response.data);
            notify({
                type: "success",
                title: "Registration Submitted",
                message: "Your Issuer account awaits Admin approval.",
            });
        } catch (err) {
            setError(extractApiError(err).message);
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <PageTransition className="flex min-h-[72vh] items-center justify-center py-8">
            <GlassCard className="w-full max-w-md p-7 sm:p-9">
                <div className="mb-7 text-center">
                    <h1 className="font-display text-2xl font-bold text-white">
                        Issuer Registration
                    </h1>
                    <p className="mt-1.5 text-sm text-purple-100/65">
                        New accounts require Admin approval before signing in.
                    </p>
                </div>

                {successData ? (
                    <div className="space-y-4 rounded-2xl border border-emerald-400/30 bg-emerald-950/40 p-5 text-center">
                        <p className="text-sm font-semibold text-emerald-200">
                            Registration Pending Approval
                        </p>
                        <p className="text-xs leading-relaxed text-emerald-100/80">
                            Account <span className="font-medium">{successData.email}</span>{" "}
                            has been registered with role{" "}
                            <span className="font-semibold">{successData.role}</span>. Share
                            your account ID with an administrator for activation:
                        </p>
                        <p className="break-all rounded-xl border border-emerald-300/20 bg-black/40 px-3 py-2 font-mono text-[11px] text-emerald-200">
                            {successData.id}
                        </p>
                        <Link to="/login" className="block pt-2">
                            <GlassButton variant="secondary" size="sm" className="w-full">
                                Back to Sign In
                            </GlassButton>
                        </Link>
                    </div>
                ) : (
                    <>
                        {error && (
                            <div
                                role="alert"
                                className="mb-5 rounded-2xl border border-rose-400/35 bg-rose-950/50 px-4 py-3 text-xs text-rose-200"
                            >
                                {error}
                            </div>
                        )}

                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div>
                                <label
                                    htmlFor="reg-name"
                                    className="mb-1.5 block text-xs font-medium text-purple-100/80"
                                >
                                    Organization / Full Name
                                </label>
                                <div className="relative">
                                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-purple-300/60" />
                                    <input
                                        id="reg-name"
                                        type="text"
                                        required
                                        value={form.name}
                                        onChange={(e) =>
                                            setForm({ ...form, name: e.target.value })
                                        }
                                        placeholder="Acme Credential Authority"
                                        className="glass-input w-full rounded-2xl py-3 pl-10 pr-4 text-sm text-white placeholder:text-white/30"
                                    />
                                </div>
                            </div>

                            <div>
                                <label
                                    htmlFor="reg-email"
                                    className="mb-1.5 block text-xs font-medium text-purple-100/80"
                                >
                                    Email Address
                                </label>
                                <div className="relative">
                                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-purple-300/60" />
                                    <input
                                        id="reg-email"
                                        type="email"
                                        required
                                        value={form.email}
                                        onChange={(e) =>
                                            setForm({ ...form, email: e.target.value })
                                        }
                                        placeholder="issuer@example.com"
                                        className="glass-input w-full rounded-2xl py-3 pl-10 pr-4 text-sm text-white placeholder:text-white/30"
                                    />
                                </div>
                            </div>

                            <div>
                                <label
                                    htmlFor="reg-password"
                                    className="mb-1.5 block text-xs font-medium text-purple-100/80"
                                >
                                    Password (8–72 characters)
                                </label>
                                <div className="relative">
                                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-purple-300/60" />
                                    <input
                                        id="reg-password"
                                        type="password"
                                        required
                                        minLength={8}
                                        maxLength={72}
                                        value={form.password}
                                        onChange={(e) =>
                                            setForm({ ...form, password: e.target.value })
                                        }
                                        placeholder="Create a strong password"
                                        className="glass-input w-full rounded-2xl py-3 pl-10 pr-4 text-sm text-white placeholder:text-white/30"
                                    />
                                </div>
                            </div>

                            <div>
                                <label
                                    htmlFor="reg-wallet"
                                    className="mb-1.5 block text-xs font-medium text-purple-100/80"
                                >
                                    Wallet Address (optional)
                                </label>
                                <div className="relative">
                                    <Wallet className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-purple-300/60" />
                                    <input
                                        id="reg-wallet"
                                        type="text"
                                        value={form.walletAddress}
                                        onChange={(e) =>
                                            setForm({
                                                ...form,
                                                walletAddress: e.target.value,
                                            })
                                        }
                                        placeholder="0x…"
                                        className="glass-input w-full rounded-2xl py-3 pl-10 pr-4 font-mono text-xs text-white placeholder:text-white/30"
                                    />
                                </div>
                            </div>

                            <GlassButton
                                type="submit"
                                variant="primary"
                                size="lg"
                                loading={submitting}
                                className="mt-2 w-full"
                            >
                                Submit Request
                                <ArrowRight className="h-4 w-4" />
                            </GlassButton>
                        </form>
                    </>
                )}

                <p className="mt-6 text-center text-xs text-purple-100/60">
                    Already approved?{" "}
                    <Link
                        to="/login"
                        className="font-medium text-purple-300 transition hover:text-white"
                    >
                        Sign In
                    </Link>
                </p>
            </GlassCard>
        </PageTransition>
    );
}
