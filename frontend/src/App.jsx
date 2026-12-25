import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { AuthProvider } from "./contexts/AuthContext.jsx";
import { ToastProvider } from "./contexts/ToastContext.jsx";
import { SessionDataProvider } from "./contexts/SessionDataContext.jsx";
import { AppLayout } from "./layouts/AppLayout.jsx";
import { ProtectedRoute } from "./routes/ProtectedRoute.jsx";

import { LandingPage } from "./pages/landing/LandingPage.jsx";
import { LoginPage, RegisterPage } from "./pages/auth/AuthPages.jsx";
import { DashboardPage } from "./pages/dashboard/DashboardPage.jsx";
import {
    AssetDetailPage,
    AssetsListPage,
    CreateAssetPage,
} from "./pages/assets/AssetsPages.jsx";
import {
    VerifyDocumentPage,
    VerifyTokenPage,
} from "./pages/verification/VerificationPages.jsx";
import { RevocationPage } from "./pages/revocation/RevocationPage.jsx";
import { AnalyticsPage } from "./pages/analytics/AnalyticsPage.jsx";
import { IssuerApprovalsPage } from "./pages/admin/IssuerApprovalsPage.jsx";

export default function App() {
    return (
        <BrowserRouter>
            <ToastProvider>
                <AuthProvider>
                    <SessionDataProvider>
                        <AnimatePresence mode="wait">
                            <Routes>
                                <Route
                                    path="/"
                                    element={
                                        <AppLayout fullWidth ambient3D={false}>
                                            <LandingPage />
                                        </AppLayout>
                                    }
                                />
                                <Route
                                    path="/login"
                                    element={
                                        <AppLayout>
                                            <LoginPage />
                                        </AppLayout>
                                    }
                                />
                                <Route
                                    path="/register"
                                    element={
                                        <AppLayout>
                                            <RegisterPage />
                                        </AppLayout>
                                    }
                                />
                                <Route
                                    path="/verify"
                                    element={
                                        <AppLayout>
                                            <VerifyTokenPage />
                                        </AppLayout>
                                    }
                                />
                                <Route
                                    path="/verify/document"
                                    element={
                                        <AppLayout>
                                            <VerifyDocumentPage />
                                        </AppLayout>
                                    }
                                />
                                <Route
                                    path="/assets"
                                    element={
                                        <AppLayout>
                                            <AssetsListPage />
                                        </AppLayout>
                                    }
                                />
                                <Route
                                    path="/assets/new"
                                    element={
                                        <AppLayout>
                                            <ProtectedRoute roles={["ISSUER"]}>
                                                <CreateAssetPage />
                                            </ProtectedRoute>
                                        </AppLayout>
                                    }
                                />
                                <Route
                                    path="/assets/:id"
                                    element={
                                        <AppLayout>
                                            <ProtectedRoute>
                                                <AssetDetailPage />
                                            </ProtectedRoute>
                                        </AppLayout>
                                    }
                                />
                                <Route
                                    path="/dashboard"
                                    element={
                                        <AppLayout>
                                            <ProtectedRoute>
                                                <DashboardPage />
                                            </ProtectedRoute>
                                        </AppLayout>
                                    }
                                />
                                <Route
                                    path="/revocation"
                                    element={
                                        <AppLayout>
                                            <ProtectedRoute roles={["ADMIN"]}>
                                                <RevocationPage />
                                            </ProtectedRoute>
                                        </AppLayout>
                                    }
                                />
                                <Route
                                    path="/analytics"
                                    element={
                                        <AppLayout>
                                            <ProtectedRoute>
                                                <AnalyticsPage />
                                            </ProtectedRoute>
                                        </AppLayout>
                                    }
                                />
                                <Route
                                    path="/admin/issuers"
                                    element={
                                        <AppLayout>
                                            <ProtectedRoute roles={["ADMIN"]}>
                                                <IssuerApprovalsPage />
                                            </ProtectedRoute>
                                        </AppLayout>
                                    }
                                />
                                <Route path="*" element={<Navigate to="/" replace />} />
                            </Routes>
                        </AnimatePresence>
                    </SessionDataProvider>
                </AuthProvider>
            </ToastProvider>
        </BrowserRouter>
    );
}
