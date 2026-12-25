import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext.jsx";
import { GlassCard, GlassButton } from "../components/ui/GlassPrimitives.jsx";
import { Link } from "react-router-dom";
import { ShieldAlert } from "lucide-react";

export function ProtectedRoute({ children, roles = null }) {
    const { isAuthenticated, user } = useAuth();
    const location = useLocation();

    if (!isAuthenticated) {
        return <Navigate to="/login" replace state={{ from: location.pathname }} />;
    }

    if (roles && !roles.includes(user?.role)) {
        return (
            <div className="mx-auto max-w-lg py-16">
                <GlassCard className="p-8 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-400/35 bg-rose-500/15 text-rose-300">
                        <ShieldAlert className="h-7 w-7" />
                    </div>
                    <h2 className="mt-5 font-display text-2xl font-bold text-white">
                        Restricted Access
                    </h2>
                    <p className="mt-2 text-sm text-white/65">
                        This section requires{" "}
                        <span className="font-semibold text-purple-200">
                            {roles.join(" or ")}
                        </span>{" "}
                        privileges. Your current role is{" "}
                        <span className="font-semibold text-white">{user?.role}</span>.
                    </p>
                    <div className="mt-6 flex justify-center gap-3">
                        <Link to="/dashboard">
                            <GlassButton variant="secondary" size="sm">
                                Return to Dashboard
                            </GlassButton>
                        </Link>
                    </div>
                </GlassCard>
            </div>
        );
    }

    return children;
}
