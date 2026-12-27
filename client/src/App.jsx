import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "./layouts/AppLayout";
import { LoadingState } from "./components/ui";
import AuthPage from "./pages/AuthPage";
import { GuestRoute, ProtectedRoute } from "./components/RouteGuards";

const OverviewPage = lazy(() => import("./pages/HomePage"));
const ApiTesterPage = lazy(() => import("./pages/ApiTesterPage"));
const CollectionsPage = lazy(() => import("./pages/CollectionsPage"));
const CollectionDetailPage = lazy(() => import("./pages/CollectionDetailPage"));
const AutomatedTestsPage = lazy(() => import("./pages/AutomatedTestsPage"));
const HistoryPage = lazy(() => import("./pages/HistoryPage"));
const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage"));
const QualityPage = lazy(() => import("./pages/QualityPage"));
const ReportsPage = lazy(() => import("./pages/ReportsPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));

export default function App() {
  return (
    <Suspense fallback={<div className="route-loading"><LoadingState /></div>}><Routes>
      <Route path="login" element={<GuestRoute><AuthPage mode="login" /></GuestRoute>} />
      <Route path="register" element={<GuestRoute><AuthPage mode="register" /></GuestRoute>} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<OverviewPage />} />
          <Route path="home" element={<Navigate to="/" replace />} />
          <Route path="tester" element={<ApiTesterPage />} />
          <Route path="collections" element={<CollectionsPage />} />
          <Route path="collections/:collectionId" element={<CollectionDetailPage />} />
          <Route path="tests" element={<AutomatedTestsPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="analytics" element={<AnalyticsPage />} />
          <Route path="quality" element={<QualityPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes></Suspense>
  );
}
