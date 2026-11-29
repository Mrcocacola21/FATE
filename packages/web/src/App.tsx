import { MatchmakingSync } from "./matchmaking/MatchmakingSync";
import { NotificationSync } from "./notifications/NotificationSync";
import { MessageDock } from "./messages/MessageDock";
import { useEffect, useState, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { authStore, useAuthStore } from "./auth/authStore";
import { AuthLayout } from "./auth/AuthLayout";
import { RequireAuth } from "./auth/RequireAuth";
import { LoginPage } from "./pages/LoginPage";
import { RegisterPage } from "./pages/RegisterPage";
import { ProfilePage } from "./pages/ProfilePage";
import { PublicProfilePage } from "./pages/PublicProfilePage";
import { FriendsPage } from "./friends/FriendsPage";
import { MatchHistoryPage, PublicMatchHistoryPage } from "./pages/MatchHistoryPage";
import { MatchDetailsPage } from "./pages/MatchDetailsPage";
import { MatchReplayPage } from "./pages/MatchReplayPage";
import { LeaderboardPage } from "./pages/LeaderboardPage";
import { ProfileSync } from "./profile/ProfileSync";
import { Lobby } from "./components/Lobby";
import { PlayPage } from "./pages/PlayPage";
import { GamePage } from "./pages/GamePage";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { FigureSetPage } from "./pages/FigureSetPage";
import { RegaliaPage } from "./pages/RegaliaPage";
import { ShopPage } from "./pages/ShopPage";
import { AchievementsPage } from "./pages/AchievementsPage";
import { InsomniaWatch, SecretToast } from "./secrets/secrets";
import { useGameStore } from "./store";
import { Heartbreak } from "./pages/Heartbreak";
import { VfxPreviewPage } from "./pages/VfxPreviewPage";
import { VFX_PREVIEW_ROUTE } from "./features/vfx/vfxPreviewScenarios";
import { AppShell } from "./layout/AppShell";
import { CapabilitiesProvider, useCapabilities } from "./layout/Capabilities";
import { PanelCard } from "./components/ui";
import { MatchInterruptedNotice } from "./components/MatchInterruptedNotice";
import { AdminGuard } from "./admin/AdminLayout";
import { AdminOverviewPage } from "./admin/AdminOverviewPage";
import { AdminUsersPage } from "./admin/AdminUsersPage";
import { AdminUserPage } from "./admin/AdminUserPage";
import { AdminMatchesPage } from "./admin/AdminMatchesPage";
import { AdminMatchPage } from "./admin/AdminMatchPage";
import { AdminAuditPage } from "./admin/AdminAuditPage";
import { AdminChatReportsPage } from "./admin/AdminChatReportsPage";
import { MenuMusicPlayer } from "./features/music/MenuMusicPlayer";

export default function App() {
  const location = useLocation();
  const path = location.pathname.replace(/\/$/, "") || "/";
  const authPage = ["/login", "/register"].includes(path);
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
                <Route path="/figures" element={<FigureSetPage />} />
                <Route path="/regalia" element={<RegaliaPage />} />
                <Route path="/shop" element={<ShopPage />} />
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
            </ApplicationPage>
          )}
        </AppShell>
        <MessageDock />
        <SecretToast />
        <InsomniaWatch />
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
      {isVfxPreviewPath && canShowVfxPreview ? (
        <VfxPreviewPage />
      ) : roomId ? (
        <GamePage />
      ) : pathname.replace(/\/$/, "") === "/lobby" ? (
        <Lobby />
      ) : (
        <PlayPage />
      )}
      <MatchInterruptedNotice />
    </ErrorBoundary>
  );
}
