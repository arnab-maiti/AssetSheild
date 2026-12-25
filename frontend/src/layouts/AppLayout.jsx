import { lazy, Suspense } from "react";
import { GlassNavbar, Footer } from "../components/layout/GlassNavbar.jsx";

const ThreeBackground = lazy(() =>
    import("../components/three/ThreeBackground.jsx").then((m) => ({
        default: m.ThreeBackground,
    }))
);

export function AppLayout({ children, ambient3D = true, fullWidth = false }) {
    return (
        <div className="ambient-silk relative flex min-h-screen flex-col overflow-x-clip">
            <div
                aria-hidden="true"
                className="hero-grid-overlay pointer-events-none fixed inset-0 -z-10"
            />
            {ambient3D && (
                <Suspense fallback={null}>
                    <ThreeBackground variant="ambient" />
                </Suspense>
            )}
            <GlassNavbar />
            <main
                className={`relative z-10 flex-1 ${
                    fullWidth ? "w-full" : "mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:py-10"
                }`}
            >
                {children}
            </main>
            <Footer />
        </div>
    );
}
