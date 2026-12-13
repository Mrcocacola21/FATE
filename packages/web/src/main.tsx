import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "@fontsource/alegreya/500.css";
import "@fontsource/alegreya/700.css";
// A real italic for the cover and the grimoire pages, not a slanted roman.
import "@fontsource/alegreya/500-italic.css";
import "./styles.css";
import "./ui/segment-tabs.css";
import "./play/play.css";
import "./ranks/ranks.css";
import "./layout/app-shell.css";
import "./layout/grimoire-sheet.css";
import "./auth/auth-cover.css";
import "./auth/sign-in-gate.css";
import "./matchmaking/match-proposal.css";
import "./features/runes/runes.css";
import "./game/grimoire-match.css";
import "./figures/figure-set.css";
import "./components/tilt/board-holograms.css";
import "./game/placementDrag/placement-drag.css";
import "./replay/replay.css";
import "./profile/profile.css";
import "./friends/friends.css";
import "./chat/chat.css";
import "./messages/messages.css";
import "./moderation/moderation.css";
import "./lobby/lobby.css";
import "./modes/draft-prep.css";
import "./notifications/notifications.css";
import "./lobby/waiting-room.css";
import "./leaderboard/leaderboard.css";
import "./admin/admin.css";
import "./i18n/localization.css";
import "./ui/grimoire-menus.css";
import "./ui/grimoire-sheets.css";
import "./cosmetics/cosmetics.css";
import "./cosmetics/regalia.css";
import "./cosmetics/shop.css";
import "./cosmetics/rewards.css";
import "./cosmetics/motion.css";
import "./components/rules/rulebook.css";
import "./ui/fit-pages.css";
import "./ui/legal-links.css";
import "./pages/pricing.css";
import "./matches/history.css";
import "./ui/effects.css";
import "./ui/cursors.css";
import { getLanguage, loadLocale, updateDocumentLanguage } from "./i18n";
import { getEffectsLevel } from "./ui/effects";
import { installEmptyClickDust } from "./ui/emptyClickDust";
import { installPageButtonClick } from "./ui/pageButtonClick";
import { BrowserRouter } from "react-router";

updateDocumentLanguage();
// Marks <html data-effects> before the first paint, so the styles follow the setting at once.
getEffectsLevel();
// Ember dust and a parchment whisper on a mouse click in empty page space.
installEmptyClickDust();
// A muted glassy tick for a button pressed on a page (the sidebar keeps its own sound).
installPageButtonClick();

// A language other than Ukrainian or English is fetched first, so the first page is in it.
void loadLocale(getLanguage()).finally(() =>
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </React.StrictMode>,
  ),
);
