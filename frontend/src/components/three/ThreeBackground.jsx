import { Component, Suspense, useEffect, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { HolographicShield } from "./HolographicShield.jsx";
import {
    useIsMobile,
    useReducedMotion,
    useTabVisible,
} from "../../hooks/useEnvironment.js";

class WebGLErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false };
    }

    static getDerivedStateFromError() {
        return { hasError: true };
    }

    componentDidCatch() {
        // Fallback silently to CSS obsidian + violet ambient background.
    }

    render() {
        if (this.state.hasError) {
            return this.props.fallback;
        }
        return this.props.children;
    }
}

function ScrollCameraRig({ reducedMotion, scrollY }) {
    useFrame((state) => {
        if (reducedMotion) return;
        const targetX = state.pointer.x * 0.45;
        const targetY = state.pointer.y * 0.25 - scrollY * 0.0012;
        state.camera.position.x += (targetX - state.camera.position.x) * 0.04;
        state.camera.position.y += (targetY - state.camera.position.y) * 0.04;
        state.camera.lookAt(0, 0, 0);
    });
    return null;
}

function StaticFallback() {
    return (
        <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
        >
            <div className="absolute right-[10%] top-[22%] h-72 w-72 rounded-full bg-violet-600/25 blur-[96px]" />
            <div className="absolute bottom-[12%] left-[8%] h-64 w-64 rounded-full bg-fuchsia-600/18 blur-[96px]" />
        </div>
    );
}

export function ThreeBackground({ variant = "ambient", className = "" }) {
    const reducedMotion = useReducedMotion();
    const isMobile = useIsMobile();
    const tabVisible = useTabVisible();
    const [scrollY, setScrollY] = useState(0);

    useEffect(() => {
        if (variant !== "hero" || reducedMotion) return;
        const onScroll = () => setScrollY(window.scrollY || 0);
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, [variant, reducedMotion]);

    const frameloop = !tabVisible || reducedMotion ? "demand" : "always";

    if (variant === "hero") {
        return (
            <div className={`pointer-events-none ${className}`} aria-hidden="true">
                <WebGLErrorBoundary fallback={<StaticFallback />}>
                    <Canvas
                        dpr={isMobile ? [1, 1.25] : [1, 1.75]}
                        camera={{ position: [0, 0.2, 7.6], fov: 42 }}
                        frameloop={frameloop}
                        gl={{
                            antialias: true,
                            alpha: true,
                            powerPreference: "high-performance",
                        }}
                        style={{ pointerEvents: "none" }}
                    >
                        <ambientLight intensity={0.45} color="#c4b5fd" />
                        <pointLight position={[5, 5, 6]} intensity={2.2} color="#c084fc" />
                        <pointLight position={[-5, -2, 4]} intensity={1.4} color="#7c3aed" />
                        <pointLight position={[0, -4, 3]} intensity={1.8} color="#a855f7" />
                        <Suspense fallback={null}>
                            <ScrollCameraRig
                                reducedMotion={reducedMotion}
                                scrollY={scrollY}
                            />
                            <HolographicShield
                                position={[0, 0.2, 0]}
                                scale={isMobile ? 0.72 : 0.96}
                                reducedMotion={reducedMotion}
                                mobile={isMobile}
                            />
                        </Suspense>
                    </Canvas>
                </WebGLErrorBoundary>
            </div>
        );
    }

    return (
        <div
            className={`pointer-events-none fixed inset-0 -z-10 ${className}`}
            aria-hidden="true"
        >
            <WebGLErrorBoundary fallback={<StaticFallback />}>
                <Canvas
                    dpr={[1, 1.25]}
                    camera={{ position: [0, 0, 8.8], fov: 45 }}
                    frameloop={frameloop}
                    gl={{
                        antialias: true,
                        alpha: true,
                        powerPreference: "low-power",
                    }}
                    style={{ opacity: 0.42, pointerEvents: "none" }}
                >
                    <ambientLight intensity={0.35} color="#c4b5fd" />
                    <pointLight position={[6, 4, 6]} intensity={1.6} color="#a855f7" />
                    <pointLight position={[-6, -3, 4]} intensity={1.1} color="#6d28d9" />
                    <Suspense fallback={null}>
                        <HolographicShield
                            position={[isMobile ? 0 : 2.8, 0.0, -1.8]}
                            scale={isMobile ? 0.52 : 0.72}
                            reducedMotion={reducedMotion}
                            mobile={isMobile}
                        />
                    </Suspense>
                </Canvas>
            </WebGLErrorBoundary>
        </div>
    );
}
