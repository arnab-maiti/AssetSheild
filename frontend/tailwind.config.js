/** @type {import('tailwindcss').Config} */
export default {
    content: ["./index.html", "./src/**/*.{js,jsx}"],
    theme: {
        extend: {
            colors: {
                obsidian: {
                    950: "#030107",
                    900: "#06030d",
                    850: "#0a0514",
                    800: "#100820",
                },
                violetGlow: {
                    300: "#d8b4fe",
                    400: "#c084fc",
                    500: "#a855f7",
                    600: "#8b5cf6",
                    700: "#7c3aed",
                    800: "#6d28d9",
                },
            },
            fontFamily: {
                sans: ["'Inter'", "system-ui", "-apple-system", "sans-serif"],
                display: ["'Space Grotesk'", "'Inter'", "system-ui", "sans-serif"],
                mono: ["'JetBrains Mono'", "ui-monospace", "monospace"],
            },
            boxShadow: {
                glass: "0 16px 48px -12px rgba(0,0,0,0.85), inset 0 1px 0 rgba(255,255,255,0.14)",
                violetGlow: "0 0 36px rgba(139, 92, 246, 0.35), 0 0 80px rgba(124, 58, 237, 0.16)",
                violetButton: "0 0 24px rgba(168, 85, 247, 0.55), inset 0 1px 0 rgba(255,255,255,0.35)",
            },
            animation: {
                "pulse-slow": "pulse 6s cubic-bezier(0.4, 0, 0.6, 1) infinite",
                float: "float 7s ease-in-out infinite",
            },
            keyframes: {
                float: {
                    "0%, 100%": { transform: "translateY(0px)" },
                    "50%": { transform: "translateY(-10px)" },
                },
            },
        },
    },
    plugins: [],
};
