import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { LoadingState } from "./ui";

export function ProtectedRoute() {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="route-loading"><LoadingState label="Verifying your session" /></div>;
  return isAuthenticated ? <Outlet /> : <Navigate to="/login" replace state={{ from: location }} />;
}

export function GuestRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="route-loading"><LoadingState label="Checking your session" /></div>;
  const target = location.state?.from;
  const safeTarget = typeof target?.pathname === "string" && target.pathname.startsWith("/") && !target.pathname.startsWith("//")
    ? `${target.pathname}${target.search || ""}${target.hash || ""}`
    : "/";
  return isAuthenticated ? <Navigate to={safeTarget} replace /> : children;
}
