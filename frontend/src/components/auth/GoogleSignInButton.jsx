import { useEffect, useRef, useState } from "react";

const GOOGLE_SCRIPT_ID = "google-identity-services-sdk";
const GOOGLE_SCRIPT_SRC = "https://accounts.google.com/gsi/client";

function loadGoogleSdk() {
    return new Promise((resolve, reject) => {
        if (window.google?.accounts?.id) {
            resolve(window.google);
            return;
        }

        const existing = document.getElementById(GOOGLE_SCRIPT_ID);
        if (existing) {
            existing.addEventListener("load", () => resolve(window.google));
            existing.addEventListener("error", () =>
                reject(new Error("Failed to load Google Sign-In SDK"))
            );
            return;
        }

        const script = document.createElement("script");
        script.id = GOOGLE_SCRIPT_ID;
        script.src = GOOGLE_SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        script.onload = () => resolve(window.google);
        script.onerror = () =>
            reject(new Error("Failed to load Google Sign-In SDK"));
        document.head.appendChild(script);
    });
}

export function GoogleSignInButton({ onCredential, onError, disabled = false }) {
    const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || "").trim();
    const buttonRef = useRef(null);
    const [sdkError, setSdkError] = useState("");

    useEffect(() => {
        if (!clientId || disabled) return;
        let cancelled = false;

        loadGoogleSdk()
            .then((google) => {
                if (cancelled || !buttonRef.current || !google?.accounts?.id) return;

                google.accounts.id.initialize({
                    client_id: clientId,
                    callback: (response) => {
                        if (!response?.credential) {
                            onError?.("Google Sign-In was cancelled or returned no credential.");
                            return;
                        }
                        onCredential?.(response.credential);
                    },
                    cancel_on_tap_outside: true,
                });

                buttonRef.current.innerHTML = "";
                google.accounts.id.renderButton(buttonRef.current, {
                    type: "standard",
                    theme: "filled_black",
                    size: "large",
                    text: "continue_with",
                    shape: "pill",
                    width: 320,
                });
            })
            .catch(() => {
                if (!cancelled) {
                    setSdkError("Google Sign-In SDK could not be loaded.");
                }
            });

        return () => {
            cancelled = true;
        };
    }, [clientId, disabled, onCredential, onError]);

    if (!clientId) {
        return (
            <div className="rounded-2xl border border-purple-200/15 bg-white/[0.03] px-4 py-2.5 text-center text-[11px] text-purple-100/55">
                Google Sign-In unavailable (configure{" "}
                <code className="text-purple-200/80">VITE_GOOGLE_CLIENT_ID</code>)
            </div>
        );
    }

    if (sdkError) {
        return (
            <div className="rounded-2xl border border-amber-400/25 bg-amber-950/30 px-4 py-2.5 text-center text-[11px] text-amber-200/85">
                {sdkError}
            </div>
        );
    }

    return (
        <div
            ref={buttonRef}
            className="flex min-h-[44px] w-full items-center justify-center overflow-hidden"
        />
    );
}
