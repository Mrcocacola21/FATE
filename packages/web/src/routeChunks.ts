import { lazy, type ComponentType } from "react";

/**
 * Pages that are not needed to sign in or to choose a match load on their own, when first
 * visited. Each loader is kept so the whole set can be fetched ahead (`preloadRoutes`), while
 * the grimoire's cover shows its loading ribbon, and nothing waits when a page is opened.
 */
const loaders: Array<() => Promise<unknown>> = [];

function page<K extends string, M extends Record<K, ComponentType>>(
  load: () => Promise<M>,
  name: K,
) {
  let pending: Promise<M> | null = null;
  const fetch = () => (pending ??= load());
  loaders.push(fetch);
  return lazy(() => fetch().then((module) => ({ default: module[name] })));
}

export const ProfilePage = page(() => import("./pages/ProfilePage"), "ProfilePage");
export const PublicProfilePage = page(
  () => import("./pages/PublicProfilePage"),
  "PublicProfilePage",
);
export const FriendsPage = page(() => import("./friends/FriendsPage"), "FriendsPage");
export const MatchHistoryPage = page(() => import("./pages/MatchHistoryPage"), "MatchHistoryPage");
export const PublicMatchHistoryPage = page(
  () => import("./pages/MatchHistoryPage"),
  "PublicMatchHistoryPage",
);
export const MatchDetailsPage = page(() => import("./pages/MatchDetailsPage"), "MatchDetailsPage");
export const MatchReplayPage = page(() => import("./pages/MatchReplayPage"), "MatchReplayPage");
export const LeaderboardPage = page(() => import("./pages/LeaderboardPage"), "LeaderboardPage");
export const FigureSetPage = page(() => import("./pages/FigureSetPage"), "FigureSetPage");
export const RegaliaPage = page(() => import("./pages/RegaliaPage"), "RegaliaPage");
export const ShopPage = page(() => import("./pages/ShopPage"), "ShopPage");
export const TermsPage = page(() => import("./pages/LegalPage"), "TermsPage");
export const RefundsPage = page(() => import("./pages/LegalPage"), "RefundsPage");
export const PrivacyPage = page(() => import("./pages/LegalPage"), "PrivacyPage");
export const PricingPage = page(() => import("./pages/PricingPage"), "PricingPage");
export const AchievementsPage = page(() => import("./pages/AchievementsPage"), "AchievementsPage");
export const Heartbreak = page(() => import("./pages/Heartbreak"), "Heartbreak");
export const GamePage = page(() => import("./pages/GamePage"), "GamePage");
export const Lobby = page(() => import("./components/Lobby"), "Lobby");
export const VfxPreviewPage = page(() => import("./pages/VfxPreviewPage"), "VfxPreviewPage");
export const AdminGuard = page(() => import("./admin/AdminLayout"), "AdminGuard");
export const AdminOverviewPage = page(
  () => import("./admin/AdminOverviewPage"),
  "AdminOverviewPage",
);
export const AdminUsersPage = page(() => import("./admin/AdminUsersPage"), "AdminUsersPage");
export const AdminUserPage = page(() => import("./admin/AdminUserPage"), "AdminUserPage");
export const AdminMatchesPage = page(() => import("./admin/AdminMatchesPage"), "AdminMatchesPage");
export const AdminMatchPage = page(() => import("./admin/AdminMatchPage"), "AdminMatchPage");
export const AdminAuditPage = page(() => import("./admin/AdminAuditPage"), "AdminAuditPage");
export const AdminChatReportsPage = page(
  () => import("./admin/AdminChatReportsPage"),
  "AdminChatReportsPage",
);

/** Fetches every page ahead; `onProgress` hears how many of how many have arrived. */
export function preloadRoutes(onProgress?: (done: number, total: number) => void): Promise<void> {
  let done = 0;
  const total = loaders.length;
  return Promise.all(
    loaders.map((load) =>
      load().then(
        () => onProgress?.(++done, total),
        () => onProgress?.(++done, total),
      ),
    ),
  ).then(() => undefined);
}
