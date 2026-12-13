import { MatchmakingSync } from "./matchmaking/MatchmakingSync";
import { NotificationSync } from "./notifications/NotificationSync";
import { MessageDock } from "./messages/MessageDock";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { authStore, useAuthStore } from "./auth/authStore";
import { AuthLayout } from "./auth/AuthLayout";
import { RequireAuth } from "./auth/RequireAuth";
import { LoginPage } from "./pages/LoginPage";
import { ForgotPasswordForm, ResetPasswordForm, VerifyDeviceForm } from "./auth/RecoveryForms";
import { RegisterPage } from "./pages/RegisterPage";
import { ProfileSync } from "./profile/ProfileSync";
import { PlayPage } from "./pages/PlayPage";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { InsomniaWatch, SecretToast, VoidClicks } from "./secrets/secrets";
import { useGameStore } from "./store";
import { VFX_PREVIEW_ROUTE } from "./features/vfx/vfxPreviewScenarios";
import { AppShell } from "./layout/AppShell";
import { CapabilitiesProvider, useCapabilities } from "./layout/Capabilities";
import { PanelCard } from "./components/ui";
import { MatchInterruptedNotice } from "./components/MatchInterruptedNotice";
import { MenuMusicPlayer } from "./features/music/MenuMusicPlayer";
import {
  AchievementsPage,
  AdminAuditPage,
  AdminChatReportsPage,
  AdminGuard,
  AdminMatchPage,
  AdminMatchesPage,
  AdminOverviewPage,
  AdminUserPage,
  AdminUsersPage,
  FigureSetPage,
  FriendsPage,
  GamePage,
  Heartbreak,
  LeaderboardPage,
  Lobby,
  MatchDetailsPage,
  MatchHistoryPage,
  MatchReplayPage,
  ProfilePage,
  PublicMatchHistoryPage,
  PublicProfilePage,
  RegaliaPage,
  ShopPage,
  TermsPage,
  RefundsPage,
  PrivacyPage,
  PricingPage,
  VfxPreviewPage,
  preloadRoutes,
} from "./routeChunks";

export default function App() {
  const location = useLocation();
  const path = location.pathname.replace(/\/$/, "") || "/";
  const authPage = [
    "/login",
    "/register",
    "/forgot-password",
    "/reset-password",
    "/verify-device",
  ].includes(path);
  const runtimePage = path === "/" || path === "/lobby" || path === VFX_PREVIEW_ROUTE;
  // Defer reconnect/runtime mounting until a gameplay route is visited. Once mounted,
  // preserve an existing live game while navigating account/history/replay pages.
  const [runtimeMounted, setRuntimeMounted] = useState(runtimePage);
  useEffect(() => {
    if (runtimePage) setRuntimeMounted(true);
  }, [runtimePage]);
  const roomId = useGameStore((state) => state.roomId);
  useEffect(() => {
    void authStore.getState().initializeSession();
  }, []);
  // Whoever arrives already signed in gets the other pages quietly, once the first is shown.
  useEffect(() => {
    const later = (globalThis as { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback;
    const run = () => void preloadRoutes();
    if (later) later(run);
    else window.setTimeout(run, 2000);
  }, []);
  return (
    <ErrorBoundary>
      <ProfileSync />
      <MatchmakingSync />
      <NotificationSync />
      <MenuMusicPlayer wanted={!roomId && path !== VFX_PREVIEW_ROUTE} />
      <CapabilitiesProvider>
        <AppShell
          standalone={authPage}
          immersive={runtimePage && (!!roomId || path === VFX_PREVIEW_ROUTE)}
        >
          {/* Preserve mounted game UI and its connection while visiting account routes. */}
          <div hidden={!runtimePage} style={{ display: runtimePage ? "contents" : "none" }}>
            {runtimeMounted && <GameRuntime active={runtimePage} />}
          </div>
          {!runtimePage && (
            <ApplicationPage standalone={authPage}>
              {/* A page loading for the first time leaves the leaf empty for that moment. */}
              <Suspense fallback={null}>
                <Routes>
                  <Route path="/admin" element={<AdminGuard />}>
                    <Route index element={<AdminOverviewPage />} />
                    <Route path="users" element={<AdminUsersPage />} />
                    <Route path="users/:userId" element={<AdminUserPage />} />
                    <Route path="matches" element={<AdminMatchesPage />} />
                    <Route path="matches/:matchId" element={<AdminMatchPage />} />
                    <Route path="audit" element={<AdminAuditPage />} />
                    <Route path="reports" element={<AdminChatReportsPage />} />
                    <Route path="*" element={<Navigate replace to="/admin" />} />
                  </Route>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/forgot-password" element={<ForgotPasswordForm />} />
                  <Route path="/reset-password" element={<ResetPasswordForm />} />
                  <Route path="/verify-device" element={<VerifyDeviceForm />} />
                  <Route path="/figures" element={<FigureSetPage />} />
                  <Route path="/regalia" element={<RegaliaPage />} />
                  <Route path="/shop" element={<ShopPage />} />
                  <Route path="/terms" element={<TermsPage />} />
                  <Route path="/refunds" element={<RefundsPage />} />
                  <Route path="/privacy" element={<PrivacyPage />} />
                  <Route path="/pricing" element={<PricingPage />} />
                  <Route path="/leaderboard" element={<LeaderboardPage />} />
                  <Route path="/heartbreak" element={<CapabilityHeartbreak />} />
                  <Route path="/users/:username" element={<PublicProfilePage />} />
                  <Route path="/users/:username/matches" element={<PublicMatchHistoryPage />} />
                  <Route
                    path="/matches"
                    element={
                      <RequireAuth>
                        <MatchHistoryPage />
                      </RequireAuth>
                    }
                  />
                  <Route path="/matches/:id" element={<MatchDetailsPage />} />
                  <Route
                    path="/matches/:id/replay"
                    element={
                      <RequireAuth>
                        <MatchReplayPage />
                      </RequireAuth>
                    }
                  />
                  <Route path="/account" element={<Navigate replace to="/profile" />} />
                  <Route
                    path="/friends"
                    element={
                      <RequireAuth>
                        <FriendsPage />
                      </RequireAuth>
                    }
                  />
                  <Route
                    path="/achievements"
                    element={
                      <RequireAuth>
                        <AchievementsPage />
                      </RequireAuth>
                    }
                  />
                  <Route
                    path="/profile"
                    element={
                      <RequireAuth>
                        <ProfilePage />
                      </RequireAuth>
                    }
                  />
                  <Route path="*" element={<Navigate replace to="/" />} />
                </Routes>
              </Suspense>
            </ApplicationPage>
          )}
        </AppShell>
        <MessageDock />
        <SecretToast />
        <InsomniaWatch />
        <VoidClicks />
      </CapabilitiesProvider>
    </ErrorBoundary>
  );
}

function ApplicationPage({ children, standalone }: { children: ReactNode; standalone: boolean }) {
  const location = useLocation();
  if (standalone) return <AuthLayout>{children}</AuthLayout>;
  if (/^\/admin(?:\/|$)/.test(location.pathname)) return <>{children}</>;
  if (/^\/(profile|achievements|friends|users\/[^/]+)\/?$/.test(location.pathname))
    return <div className="mx-auto w-full min-w-0 max-w-6xl">{children}</div>;
  if (
    ["/figures", "/regalia", "/shop", "/heartbreak", "/leaderboard"].includes(
      location.pathname.replace(/\/$/, ""),
    ) ||
    /^\/matches\/[^/]+\/replay\/?$/.test(location.pathname)
  )
    return <>{children}</>;
  return (
    <PanelCard className="information-page mx-auto w-full max-w-4xl p-5 sm:p-7">
      {children}
    </PanelCard>
  );
}

function CapabilityHeartbreak() {
  const capabilities = useCapabilities();
  if (!capabilities) return null;
  return capabilities.testRooms.enabled ? <Heartbreak /> : <Navigate replace to="/" />;
}

function GameRuntime({ active }: { active: boolean }) {
  const authStatus = useAuthStore((state) => state.status);
  const joined = useGameStore((state) => state.joined);
  const roomId = useGameStore((state) => state.roomId);
  const resumeRoom = useGameStore((state) => state.resumeRoom);
  useEffect(() => {
    if (active && authStatus === "authenticated" && !joined) void resumeRoom();
  }, [active, authStatus, joined, resumeRoom]);
  const isVfxPreviewPath =
    typeof window !== "undefined" && window.location.pathname === VFX_PREVIEW_ROUTE;
  const { pathname } = useLocation();
  const canShowVfxPreview = import.meta.env.DEV || import.meta.env.VITE_ENABLE_TEST_ROOM === "true";
  useEffect(() => {
    if (!active) return;
    void resumeRoom();

    const refreshRoomSnapshot = () => {
      void resumeRoom({ force: true });
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") refreshRoomSnapshot();
    };

    window.addEventListener("online", refreshRoomSnapshot);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("online", refreshRoomSnapshot);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [active, resumeRoom]);
  return (
    <ErrorBoundary>
      <Suspense fallback={null}>
        {isVfxPreviewPath && canShowVfxPreview ? (
          <VfxPreviewPage />
        ) : roomId ? (
          <GamePage />
        ) : pathname.replace(/\/$/, "") === "/lobby" ? (
          <Lobby />
        ) : (
          <PlayPage />
        )}
      </Suspense>
      <MatchInterruptedNotice />
    </ErrorBoundary>
  );
}
