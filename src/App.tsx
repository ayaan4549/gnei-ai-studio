import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { DashboardLayout } from "@/components/DashboardLayout";
import { LoadingScreen } from "@/components/LoadingScreen";
import { AuthPage } from "@/pages/AuthPage";
import { ResetPasswordPage } from "@/pages/ResetPasswordPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { CreationStudioPage } from "@/pages/CreationStudioPage";
import { LibraryPage } from "@/pages/LibraryPage";
import { AccountPage } from "@/pages/AccountPage";
import { AdminPage } from "@/pages/AdminPage";
import { NotFoundPage } from "@/pages/NotFoundPage";

function ProtectedRoutes() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/auth" replace state={{ from: location.pathname }} />;
  return <DashboardLayout />;
}

function AdminOnly() {
  const { isAdmin, loading, profileLoading, profile, user } = useAuth();
  if (loading || profileLoading || (user && profile?.id !== user.id)) return <LoadingScreen />;
  return isAdmin ? <AdminPage /> : <Navigate to="/dashboard" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/auth" element={<AuthPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route element={<ProtectedRoutes />}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/image-studio" element={<CreationStudioPage kind="image" />} />
        <Route path="/video-studio" element={<CreationStudioPage kind="video" />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/admin" element={<AdminOnly />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
