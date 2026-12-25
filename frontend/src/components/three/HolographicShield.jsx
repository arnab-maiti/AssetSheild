import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import * as THREE from "three";

function createShieldShape() {
    const s = new THREE.Shape();
    s.moveTo(0, 1.85);
    s.bezierCurveTo(0.45, 1.62, 1.15, 1.48, 1.42, 1.38);
    s.bezierCurveTo(1.52, 0.35, 1.28, -0.82, 0, -1.78);
    s.bezierCurveTo(-1.28, -0.82, -1.52, 0.35, -1.42, 1.38);
    s.bezierCurveTo(-1.15, 1.48, -0.45, 1.62, 0, 1.85);
    return s;
}

function createInnerShieldShape() {
    const s = new THREE.Shape();
    s.moveTo(0, 1.48);
    s.bezierCurveTo(0.35, 1.3, 0.9, 1.18, 1.1, 1.1);
    s.bezierCurveTo(1.18, 0.28, 0.98, -0.62, 0, -1.38);
    s.bezierCurveTo(-0.98, -0.62, -1.18, 0.28, -1.1, 1.1);
    s.bezierCurveTo(-0.9, 1.18, -0.35, 1.3, 0, 1.48);
    return s;
}

function createHexShape(radius = 0.62) {
    const s = new THREE.Shape();
    for (let i = 0; i < 6; i += 1) {
        const angle = (i * Math.PI) / 3 + Math.PI / 6;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (i === 0) s.moveTo(x, y);
        else s.lineTo(x, y);
    }
    s.closePath();
    return s;
}

function FloatingGlassCube({ position, size = 0.72, speed = 0.5, rotOffset = 0 }) {
    const ref = useRef();
    const edgeGeo = useMemo(() => {
        const box = new THREE.BoxGeometry(size, size, size);
        const edges = new THREE.EdgesGeometry(box);
        box.dispose();
        return edges;
    }, [size]);

    useEffect(() => () => edgeGeo.dispose(), [edgeGeo]);

    useFrame((state) => {
        if (!ref.current) return;
        const t = state.clock.getElapsedTime();
        ref.current.rotation.x = t * speed * 0.45 + rotOffset;
        ref.current.rotation.y = t * speed * 0.6 + rotOffset;
        ref.current.position.y = position[1] + Math.sin(t * speed + rotOffset) * 0.18;
    });

    return (
        <group ref={ref} position={position}>
            <mesh>
                <boxGeometry args={[size, size, size]} />
                <meshPhysicalMaterial
                    color="#c4b5fd"
                    emissive="#5b21b6"
                    emissiveIntensity={0.35}
                    roughness={0.08}
                    metalness={0.18}
                    transparent
                    opacity={0.28}
                    clearcoat={1}
                    clearcoatRoughness={0.05}
                />
            </mesh>
            <mesh>
                <boxGeometry args={[size * 0.48, size * 0.48, size * 0.48]} />
                <meshStandardMaterial
                    color="#a855f7"
                    emissive="#9333ea"
                    emissiveIntensity={1.25}
                    roughness={0.2}
                    metalness={0.7}
                    transparent
                    opacity={0.85}
                />
            </mesh>
            <lineSegments geometry={edgeGeo}>
                <lineBasicMaterial color="#e9d5ff" transparent opacity={0.72} />
            </lineSegments>
        </group>
    );
}

function ChromeOrb({ position, radius = 0.24, speed = 0.7, phase = 0 }) {
    const ref = useRef();

    useFrame((state) => {
        if (!ref.current) return;
        const t = state.clock.getElapsedTime();
        ref.current.position.y = position[1] + Math.sin(t * speed + phase) * 0.16;
        ref.current.position.x = position[0] + Math.cos(t * speed * 0.55 + phase) * 0.1;
    });

    return (
        <mesh ref={ref} position={position}>
            <sphereGeometry args={[radius, 32, 32]} />
            <meshPhysicalMaterial
                color="#ede9fe"
                emissive="#6d28d9"
                emissiveIntensity={0.22}
                metalness={0.92}
                roughness={0.08}
                clearcoat={1}
            />
        </mesh>
    );
}

function HolographicParticles({ count = 140 }) {
    const pointsRef = useRef();

    const { positions, colors } = useMemo(() => {
        const pos = new Float32Array(count * 3);
        const col = new Float32Array(count * 3);
        const palette = [
            new THREE.Color("#c084fc"),
            new THREE.Color("#8b5cf6"),
            new THREE.Color("#e879f9"),
            new THREE.Color("#f5f3ff"),
        ];

        for (let i = 0; i < count; i += 1) {
            const radius = 3.2 + Math.random() * 6.8;
            const theta = Math.random() * Math.PI * 2;
            const y = (Math.random() - 0.5) * 6.5;

            pos[i * 3] = Math.cos(theta) * radius;
            pos[i * 3 + 1] = y;
            pos[i * 3 + 2] = Math.sin(theta) * radius - 1.5;

            const c = palette[i % palette.length];
            col[i * 3] = c.r;
            col[i * 3 + 1] = c.g;
            col[i * 3 + 2] = c.b;
        }
        return { positions: pos, colors: col };
    }, [count]);

    useFrame((state) => {
        if (!pointsRef.current) return;
        const t = state.clock.getElapsedTime();
        pointsRef.current.rotation.y = t * 0.045;
        pointsRef.current.position.y = Math.sin(t * 0.25) * 0.14;
    });

    return (
        <points ref={pointsRef}>
            <bufferGeometry>
                <bufferAttribute
                    attach="attributes-position"
                    count={count}
                    array={positions}
                    itemSize={3}
                />
                <bufferAttribute
                    attach="attributes-color"
                    count={count}
                    array={colors}
                    itemSize={3}
                />
            </bufferGeometry>
            <pointsMaterial
                size={0.055}
                vertexColors
                transparent
                opacity={0.78}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
            />
        </points>
    );
}

export function HolographicShield({
    position = [0, 0.25, 0],
    scale = 1,
    reducedMotion = false,
    mobile = false,
}) {
    const groupRef = useRef();
    const ring1Ref = useRef();
    const ring2Ref = useRef();
    const cubeCoreRef = useRef();
    const pedestalRingRef = useRef();

    const shieldGeo = useMemo(() => {
        const g = new THREE.ExtrudeGeometry(createShieldShape(), {
            depth: 0.24,
            bevelEnabled: true,
            bevelSegments: 4,
            steps: 1,
            bevelSize: 0.08,
            bevelThickness: 0.08,
        });
        g.center();
        return g;
    }, []);

    const innerShieldGeo = useMemo(() => {
        const g = new THREE.ExtrudeGeometry(createInnerShieldShape(), {
            depth: 0.14,
            bevelEnabled: true,
            bevelSegments: 3,
            steps: 1,
            bevelSize: 0.04,
            bevelThickness: 0.04,
        });
        g.center();
        return g;
    }, []);

    const hexGeo = useMemo(() => {
        const g = new THREE.ExtrudeGeometry(createHexShape(0.62), {
            depth: 0.12,
            bevelEnabled: true,
            bevelSegments: 2,
            steps: 1,
            bevelSize: 0.04,
            bevelThickness: 0.04,
        });
        g.center();
        return g;
    }, []);

    const shieldEdgeGeo = useMemo(
        () => new THREE.EdgesGeometry(shieldGeo, 18),
        [shieldGeo]
    );

    const coreEdgeGeo = useMemo(() => {
        const box = new THREE.BoxGeometry(0.5, 0.5, 0.5);
        const edges = new THREE.EdgesGeometry(box);
        box.dispose();
        return edges;
    }, []);

    useEffect(() => {
        return () => {
            shieldGeo.dispose();
            innerShieldGeo.dispose();
            hexGeo.dispose();
            shieldEdgeGeo.dispose();
            coreEdgeGeo.dispose();
        };
    }, [shieldGeo, innerShieldGeo, hexGeo, shieldEdgeGeo, coreEdgeGeo]);

    useFrame((state) => {
        const t = state.clock.getElapsedTime();
        const px = reducedMotion ? 0 : state.pointer.x;
        const py = reducedMotion ? 0 : state.pointer.y;

        if (groupRef.current) {
            const targetRotY = px * 0.28 + (reducedMotion ? 0 : Math.sin(t * 0.35) * 0.12);
            const targetRotX = -py * 0.14;
            groupRef.current.rotation.y = THREE.MathUtils.lerp(
                groupRef.current.rotation.y,
                targetRotY,
                0.05
            );
            groupRef.current.rotation.x = THREE.MathUtils.lerp(
                groupRef.current.rotation.x,
                targetRotX,
                0.05
            );
        }

        if (!reducedMotion) {
            if (ring1Ref.current) {
                ring1Ref.current.rotation.z = t * 0.35;
                ring1Ref.current.rotation.x = Math.PI * 0.42 + Math.sin(t * 0.4) * 0.06;
            }
            if (ring2Ref.current) {
                ring2Ref.current.rotation.z = -t * 0.28;
                ring2Ref.current.rotation.y = t * 0.18;
            }
            if (cubeCoreRef.current) {
                cubeCoreRef.current.rotation.y = t * 0.7;
                cubeCoreRef.current.rotation.x = t * 0.35;
            }
            if (pedestalRingRef.current) {
                pedestalRingRef.current.rotation.z = t * 0.22;
            }
        }
    });

    return (
        <group position={position} scale={scale}>
            <group ref={groupRef}>
                <Float
                    speed={reducedMotion ? 0 : 1.8}
                    rotationIntensity={reducedMotion ? 0 : 0.12}
                    floatIntensity={reducedMotion ? 0 : 0.35}
                >
                    {/* Outer luminous violet glass shield */}
                    <mesh geometry={shieldGeo}>
                        <meshPhysicalMaterial
                            color="#a855f7"
                            emissive="#6d28d9"
                            emissiveIntensity={0.62}
                            metalness={0.35}
                            roughness={0.14}
                            transparent
                            opacity={0.48}
                            clearcoat={1}
                            clearcoatRoughness={0.05}
                        />
                    </mesh>

                    {/* Inner frosted shield face */}
                    <mesh geometry={innerShieldGeo} position={[0, 0, 0.11]}>
                        <meshPhysicalMaterial
                            color="#1e1038"
                            emissive="#7c3aed"
                            emissiveIntensity={0.38}
                            metalness={0.55}
                            roughness={0.22}
                            transparent
                            opacity={0.78}
                        />
                    </mesh>

                    {/* Rim wireframe glow */}
                    <lineSegments geometry={shieldEdgeGeo}>
                        <lineBasicMaterial color="#e9d5ff" transparent opacity={0.58} />
                    </lineSegments>

                    {/* Central glowing hexagon emblem */}
                    <mesh geometry={hexGeo} position={[0, 0.08, 0.24]}>
                        <meshStandardMaterial
                            color="#c084fc"
                            emissive="#9333ea"
                            emissiveIntensity={1.15}
                            metalness={0.6}
                            roughness={0.18}
                            transparent
                            opacity={0.86}
                        />
                    </mesh>

                    {/* Inner spinning blockchain cube */}
                    <group ref={cubeCoreRef} position={[0, 0.08, 0.38]}>
                        <mesh>
                            <boxGeometry args={[0.42, 0.42, 0.42]} />
                            <meshPhysicalMaterial
                                color="#f3e8ff"
                                emissive="#a855f7"
                                emissiveIntensity={1.3}
                                metalness={0.4}
                                roughness={0.1}
                                transparent
                                opacity={0.85}
                            />
                        </mesh>
                        <lineSegments geometry={coreEdgeGeo}>
                            <lineBasicMaterial color="#ffffff" transparent opacity={0.85} />
                        </lineSegments>
                    </group>
                </Float>

                {/* Violet orbital rings */}
                <mesh ref={ring1Ref} rotation={[Math.PI * 0.42, 0.15, 0]}>
                    <torusGeometry args={[2.35, 0.022, 16, 120]} />
                    <meshStandardMaterial
                        color="#e9d5ff"
                        emissive="#a855f7"
                        emissiveIntensity={1.55}
                        transparent
                        opacity={0.82}
                    />
                </mesh>

                <mesh ref={ring2Ref} rotation={[Math.PI * 0.58, -0.35, 0.2]}>
                    <torusGeometry args={[2.85, 0.015, 16, 120]} />
                    <meshStandardMaterial
                        color="#c084fc"
                        emissive="#7c3aed"
                        emissiveIntensity={1.25}
                        transparent
                        opacity={0.55}
                    />
                </mesh>

                {/* Orbiting holographic cubes */}
                {!mobile && (
                    <>
                        <FloatingGlassCube position={[-2.35, 1.15, 0.35]} size={0.78} speed={0.55} rotOffset={0.5} />
                        <FloatingGlassCube position={[2.4, 1.05, -0.3]} size={0.74} speed={0.48} rotOffset={1.9} />
                        <FloatingGlassCube position={[-2.15, -1.1, 0.6]} size={0.62} speed={0.62} rotOffset={3.1} />
                        <FloatingGlassCube position={[2.2, -1.05, 0.45]} size={0.66} speed={0.52} rotOffset={4.4} />
                    </>
                )}

                {/* Reflective chrome/glass orbs */}
                <ChromeOrb position={[-1.6, 2.0, -0.6]} radius={0.22} speed={0.65} phase={0.2} />
                <ChromeOrb position={[1.95, 1.95, -0.8]} radius={0.18} speed={0.8} phase={1.7} />
                <ChromeOrb position={[0.15, -1.85, 1.1]} radius={0.16} speed={0.72} phase={2.9} />
            </group>

            {/* Holographic pedestal base */}
            <group position={[0, -2.18, 0]}>
                <mesh>
                    <cylinderGeometry args={[1.65, 1.95, 0.14, 64]} />
                    <meshPhysicalMaterial
                        color="#1c0d36"
                        emissive="#6d28d9"
                        emissiveIntensity={0.45}
                        metalness={0.8}
                        roughness={0.18}
                    />
                </mesh>
                <mesh position={[0, 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                    <ringGeometry args={[1.2, 1.62, 64]} />
                    <meshStandardMaterial
                        color="#d8b4fe"
                        emissive="#a855f7"
                        emissiveIntensity={1.6}
                        transparent
                        opacity={0.78}
                        side={THREE.DoubleSide}
                    />
                </mesh>
                <mesh ref={pedestalRingRef} position={[0, 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                    <ringGeometry args={[1.95, 2.02, 64]} />
                    <meshStandardMaterial
                        color="#c084fc"
                        emissive="#8b5cf6"
                        emissiveIntensity={1.4}
                        transparent
                        opacity={0.55}
                        side={THREE.DoubleSide}
                    />
                </mesh>
            </group>

            <HolographicParticles count={mobile ? 55 : 150} />
        </group>
    );
}
