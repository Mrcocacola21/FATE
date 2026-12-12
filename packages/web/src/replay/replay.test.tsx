import assert from "node:assert/strict";
import test, { afterEach, beforeEach } from "node:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  type NavigateFunction,
} from "react-router";
import { createEmptyGame, makeReplayView } from "rules";
import { MatchReplayPage } from "../pages/MatchReplayPage";
import { MatchDetailsPage } from "../pages/MatchDetailsPage";
import {
  replayApi,
  parseReplayMetadata,
  parseReplayState,
  parseReplayEvents,
  createReplayApi,
} from "../api/replayApi";
import { matchApi } from "../api/matchApi";
import { createApiClient, ApiError } from "../api/client";
import { translate, setLanguage, localeRegistry } from "../i18n";
import { replayRevisions, parseRevision, ReplayStateCache, REPLAY_CACHE_LIMIT } from "./navigation";
import type { ReplayDraftEvent, ReplayMetadata, ReplayStateResponse } from "./types";
import { replayDraftView } from "./ReplayDraft";
import { getHeroDisplayName } from "../i18n/displayMetadata";
import { authStore } from "../auth/authStore";

const metadata: ReplayMetadata = {
  matchId: "replay-one",
  status: "FINISHED",
  matchType: "CASUAL",
  gameMode: "classic",
  initialRevision: 0,
  finalRevision: 4,
  participants: (["P1", "P2"] as const).map((seat) => ({
    seat,
    userId: null,
    displayName: `Historical ${seat}`,
    username: null,
    avatarUrl: null,
    figureFrame: null,
    outcome: seat === "P1" ? "WIN" : "LOSS",
  })),
  winnerSeat: "P1",
  finishReason: "allEnemyUnitsDefeated",
  startedAt: null,
  finishedAt: null,
  durationMs: 1000,
  timeline: [1, 2, 4].map((revision) => ({
    revision,
    actorSeat: "P1",
    actionType: "endTurn",
    createdAt: "2026-01-01T12:00:00Z",
  })),
  draft: null,
};
const response = (revision: number): ReplayStateResponse => ({
  matchId: metadata.matchId,
  revision,
  state: makeReplayView(createEmptyGame()),
  action: metadata.timeline.find((a) => a.revision === revision) ?? null,
});
const originalReplay = { ...replayApi },
  originalMatch = { ...matchApi },
  originalAuth = authStore.getState();
let renderer: ReactTestRenderer | undefined, navigate: NavigateFunction;
let location = "";
const calls: number[] = [],
  signals: (AbortSignal | undefined)[] = [];
function Probe() {
  navigate = useNavigate();
  const value = useLocation();
  location = value.pathname + value.search;
  return null;
}
beforeEach(() => {
  setLanguage("en", null);
  calls.length = 0;
  signals.length = 0;
  replayApi.getMetadata = async () => metadata;
  replayApi.getEvents = async () => ({ matchId: metadata.matchId, revisions: [], units: [] });
  replayApi.getState = async (_id, revision, signal) => {
    calls.push(revision);
    signals.push(signal);
    return response(revision);
  };
});
afterEach(() => {
  if (renderer) act(() => renderer?.unmount());
  renderer = undefined;
  Object.assign(replayApi, originalReplay);
  Object.assign(matchApi, originalMatch);
  authStore.setState(originalAuth, true);
});
async function mount(path = "/matches/replay-one/replay", details = false) {
  await act(async () => {
    renderer = create(
      <MemoryRouter initialEntries={[path]}>
        <Probe />
        <Routes>
          <Route path="/matches/:id/replay" element={<MatchReplayPage />} />
          {details && <Route path="/matches/:id" element={<MatchDetailsPage />} />}
        </Routes>
      </MemoryRouter>,
    );
  });
}
async function click(label: string) {
  await act(async () =>
    renderer!.root.findByProps({ "aria-label": translate(`replay.${label}`) }).props.onClick(),
  );
}
const text = () => JSON.stringify(renderer?.toJSON());
/** The revision the transport says the replay stands on. */
const shownRevision = () =>
  renderer!.root.findByProps({ "data-testid": "replay-visible-revision" }).props["data-revision"];

test("replay keeps the persisted Casual or Rated classification visible", async () => {
  await mount();
  assert(text().includes("Casual"));
  act(() => renderer?.unmount());
  replayApi.getMetadata = async () => ({ ...metadata, matchType: "RATED" });
  await mount();
  assert(text().includes("Rated"));
});

for (const locale of localeRegistry) {
  test(`replay navigation and historical board remain usable in ${locale.code}`, async () => {
    setLanguage(locale.code, null);
    await mount();
    assert(text().includes("Historical P1"));
    assert(text().includes(translate("matchTypes.CASUAL")));
    assert(
      renderer!.root.findAll(
        (node) =>
          node.props.dir === "ltr" && String(node.props.className).includes("battlefield-frame"),
      ).length === 1,
    );
    await click("next");
    assert.deepEqual(calls, [0, 1]);
    await click("end");
    assert.deepEqual(calls, [0, 1, 4]);
    assert(renderer!.root.findByProps({ "aria-label": translate("replay.end") }).props.disabled);
  });
}

test("page loads only one board, historical participants/result, and disables gameplay", async () => {
  await mount();
  assert(text().includes("Historical P1"));
  assert(text().includes("Historical P2"));
  assert(text().includes("Historical P1 won"));
  assert.equal(shownRevision(), 0);
  assert.deepEqual(calls, [0]);
  // The shared board renders native disabled buttons; invoking click handlers remains inert.
  const boardButtons = renderer!.root.findAll(
    (node) => node.type === "button" && node.props.disabled === true && node.props.onMouseEnter,
  );
  assert.equal(boardButtons.length, 81);
  for (const cell of boardButtons) cell.props.onClick();
  assert.deepEqual(calls, [0]);
  assert(
    renderer!.root.findByProps({ "aria-label": translate("replay.beginning") }).props.disabled,
  );
  assert(renderer!.root.findByProps({ "aria-label": translate("replay.previous") }).props.disabled);
});

test("previous/next follow actual timeline gaps and beginning/end use endpoints", async () => {
  await mount("/matches/replay-one/replay?revision=2");
  assert.deepEqual(calls, [2]);
  await click("next");
  assert(location.endsWith("revision=4"));
  assert.equal(shownRevision(), 4);
  assert(renderer!.root.findByProps({ "aria-label": translate("replay.end") }).props.disabled);
  await click("previous");
  assert(location.endsWith("revision=2"));
  await click("beginning");
  assert(location.endsWith("revision=0"));
  await click("end");
  assert(location.endsWith("revision=4"));
  assert.deepEqual(calls, [2, 4, 0], "recent results are reused");
});

test("malformed URL revisions show feedback without fetching; URL and history retain selection", async () => {
  await mount();
  await click("next");
  await click("next");
  assert(location.endsWith("revision=2"));
  assert.deepEqual(calls, [0, 1, 2]);
  await act(async () => navigate(-1));
  assert(location.endsWith("revision=1"));
  assert.equal(shownRevision(), 1);
  await act(async () => navigate(-1));
  assert(!location.includes("revision="));
  assert.equal(shownRevision(), 0);
  for (const value of ["3", "-1", "999", "1.5", "invalid", ""]) {
    await act(async () => navigate(`/matches/replay-one/replay?revision=${value}`));
    assert(text().includes(translate("replay.invalidRevision")), value);
  }
  assert.deepEqual(calls, [0, 1, 2]);
});

test("slow obsolete state cannot replace newest revision, even if transport ignores abort", async () => {
  let resolveSlow: (value: ReplayStateResponse) => void = () => undefined;
  replayApi.getState = async (_id, revision, signal) => {
    calls.push(revision);
    signals.push(signal);
    if (revision === 1)
      return new Promise((resolve) => {
        resolveSlow = resolve;
      });
    return response(revision);
  };
  await mount();
  await click("next");
  assert.deepEqual(calls, [0, 1]);
  await click("next");
  assert.equal(shownRevision(), 2);
  assert(signals[1]?.aborted);
  await act(async () => resolveSlow(response(1)));
  assert.equal(shownRevision(), 2);
  assert(location.endsWith("revision=2"));
});

test("scrubbing debounces requests and maps slider indices to real revisions", async () => {
  await mount();
  await act(async () => {
    const range = renderer!.root.findByProps({ id: "replay-scrubber" });
    for (const value of ["1", "2", "3"]) range.props.onChange({ target: { value } });
  });
  assert.deepEqual(calls, [0]);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 220));
  });
  assert.deepEqual(calls, [0, 4]);
});

test("100 actions do not trigger mass prefetch; cache stays bounded", async () => {
  const long = {
    ...metadata,
    finalRevision: 100,
    timeline: Array.from({ length: 100 }, (_, i) => ({ ...metadata.timeline[0], revision: i + 1 })),
  };
  replayApi.getMetadata = async () => long;
  await mount();
  assert.deepEqual(calls, [0]);
  const cache = new ReplayStateCache();
  for (let i = 0; i < 100; i++) {
    cache.set(response(i));
    assert(cache.size <= REPLAY_CACHE_LIMIT);
  }
  assert.equal(cache.get(0), undefined);
  assert(cache.get(99));
  assert.deepEqual(replayRevisions(metadata), [0, 1, 2, 4]);
  assert.equal(parseRevision("3", [0, 1, 2, 4]), null);
});

test("controlled unavailable and state errors keep metadata/controls available", async () => {
  replayApi.getState = async () => {
    throw new ApiError("REPLAY_ACTION_GAP", 409);
  };
  await mount();
  assert(text().includes(translate("replay.integrityError")));
  assert(text().includes("Historical P1"));
  // The retry button carries a translated label, never a raw key.
  assert(text().includes(translate("replay.retry")));
  assert(!text().includes("matches.retry"));
});

test("Match Details enables replay only after successful availability metadata", async () => {
  authStore.setState({ status: "authenticated" });
  matchApi.getMatchDetails = async () => ({
    id: metadata.matchId,
    status: "FINISHED",
    matchType: "CASUAL",
    gameMode: "classic",
    createdAt: "2026-01-01",
    startedAt: null,
    finishedAt: null,
    durationMs: null,
    finishReason: null,
    finalRevision: 4,
    turnCount: null,
    winner: null,
    loser: null,
    participants: metadata.participants,
  });
  await mount("/matches/replay-one", true);
  assert(text().includes(translate("replay.watch")));
  act(() => renderer?.unmount());
  replayApi.getMetadata = async () => {
    throw new ApiError("MATCH_NOT_REPLAYABLE", 409);
  };
  await mount("/matches/replay-one", true);
  assert(!text().includes(translate("replay.watch")));
  assert(text().includes(translate("replay.unavailable")));
});

test("explicit decoders reject malformed DTOs and API passes cancellation signal", async () => {
  assert.deepEqual(parseReplayMetadata(metadata), metadata);
  assert.deepEqual(parseReplayState(response(0)), response(0));
  for (const durationUnit of ["turn", "round"] as const) {
    const storm = response(0);
    storm.state.arenaId = "storm";
    storm.state.arenaEffects = [
      { id: "storm", effectId: "storm", remaining: 3, durationUnit, startedTurnNumber: 1 },
    ];
    assert.deepEqual(
      parseReplayState(storm),
      storm,
      "Current and historical storm durations remain readable",
    );
  }
  assert.throws(
    () => parseReplayMetadata({ ...metadata, timeline: [...metadata.timeline].reverse() }),
    /INVALID_RESPONSE/,
  );
  assert.throws(
    () => parseReplayState({ ...response(0), state: { ...response(0).state, boardSize: -1 } }),
    /INVALID_RESPONSE/,
  );
  const seen: { url: string; signal?: AbortSignal | null }[] = [];
  const controller = new AbortController();
  const api = createReplayApi(
    createApiClient("https://api.example.test", async (url, init) => {
      seen.push({ url: String(url), signal: init?.signal });
      return new Response(JSON.stringify(response(2)), { status: 200 });
    }),
  );
  await api.getState(metadata.matchId, 2, controller.signal);
  assert(seen[0].url.endsWith("/replay/state?revision=2"));
  assert.equal(seen[0].signal, controller.signal);
  await assert.rejects(api.getState(metadata.matchId, 4), /INVALID_RESPONSE/);
});

// Revisions 1-2 ready, 3 draftStarted, 4-5 rolls, 6-7 sides, 8 rule, 9-12 bans, 13-14 picks, 15 startGame.
const draftEvents: ReplayDraftEvent[] = [
  { revision: 4, type: "roll", player: "P1", dice: [4, 5] },
  { revision: 5, type: "roll", player: "P2", dice: [2, 4] },
  { revision: 6, type: "chooseRight", player: "P1", right: "draft" },
  { revision: 6, type: "chooseDraftSide", player: "P1", side: "first" },
  { revision: 7, type: "chooseFieldSide", player: "P2", side: "chooseRule" },
  { revision: 8, type: "chooseRule", player: "P2", ruleId: "normal_rule" },
  { revision: 9, type: "ban", player: "P1", heroId: "sans", primaryClass: "trickster", step: 1, round: 1 },
  { revision: 10, type: "ban", player: "P2", heroId: "guts", primaryClass: "berserker", step: 2, round: 1 },
  { revision: 11, type: "pick", player: "P1", heroId: "odin", primaryClass: "rider", step: 3 },
  { revision: 12, type: "pick", player: "P2", heroId: "loki", primaryClass: "trickster", step: 4 },
  { revision: 12, type: "banSkipped", player: "P1", step: 5, round: 2 },
  { revision: 13, type: "pick", player: "P2", heroId: "jebe", primaryClass: "archer", step: 6 },
];
const draftMetadata: ReplayMetadata = {
  ...metadata,
  gameMode: "draft",
  finalRevision: 15,
  timeline: Array.from({ length: 15 }, (_, i) => ({ ...metadata.timeline[0], revision: i + 1 })),
  draft: { legacy: false, startRevision: 3, events: draftEvents },
};
function draftReplayApi() {
  replayApi.getMetadata = async () => draftMetadata;
  replayApi.getState = async (_id, revision) => {
    calls.push(revision);
    const lobby = makeReplayView(createEmptyGame());
    return {
      matchId: metadata.matchId,
      revision,
      state: revision >= 14 ? { ...lobby, phase: "battle" } : lobby,
      action: null,
    };
  };
}

test("draft view numbers steps, groups ban rounds and hides later picks from the rosters", () => {
  const view = replayDraftView(draftMetadata.draft!, 11);
  assert.deepEqual(
    view.steps.map((step) => [step.step, step.kind, step.state]),
    [
      [1, "ban", "done"],
      [2, "ban", "done"],
      [3, "pick", "current"],
      [4, "pick", "future"],
      [5, "skip", "future"],
      [6, "pick", "future"],
    ],
  );
  assert.deepEqual(
    view.groups.map((group) => [group.kind, group.round, group.steps.length]),
    [
      ["ban", 1, 2],
      ["pick", null, 2],
      ["ban", 2, 1],
      ["pick", null, 1],
    ],
  );
  assert.equal(view.picks.P1.rider?.heroId, "odin");
  assert.equal(view.picks.P2.trickster, undefined);
  assert.deepEqual(view.privileges, {
    rolls: { P1: 9, P2: 6 },
    winner: "P1",
    firstPicker: "P1",
    placementFirst: "P1",
    ruleId: "normal_rule",
  });
  assert.equal(replayDraftView({ ...draftMetadata.draft!, legacy: true }, 11).privileges, null);
});

test("draft revisions show the draft table instead of the empty board; steps navigate", async () => {
  draftReplayApi();
  await mount("/matches/replay-one/replay?revision=11");
  const table = renderer!.root.findByProps({ "data-testid": "replay-draft-table" });
  assert(table);
  assert.equal(renderer!.root.findAllByProps({ className: "replay-board" }).length, 0);
  const current = renderer!.root.findAll(
    (node) => node.type === "button" && node.props["aria-current"] === "step",
  );
  assert.equal(current.length, 1);
  assert.deepEqual(
    current[0].findByProps({ className: "replay-draft-step__hero" }).children,
    [getHeroDisplayName("odin", "odin", "en")],
  );
  assert(text().includes(translate("replay.draft.middleBans")));
  assert(text().includes(translate("draftPrep.ledgerFirstPick")));
  const skip = renderer!.root.findAll(
    (node) => node.type === "button" && node.props.className === "replay-draft-step",
  )[4];
  await act(async () => skip.props.onClick());
  assert(location.endsWith("revision=12"));
});

test("battle revisions show the board; the draft stays in the chronicle and a seek away", async () => {
  draftReplayApi();
  await mount("/matches/replay-one/replay?revision=14");
  assert.equal(renderer!.root.findAllByProps({ "data-testid": "replay-draft-table" }).length, 0);
  const lines = renderer!.root.findAll(
    (node) => node.type === "button" && String(node.props.className).includes("replay-chronicle__line"),
  );
  // Two initiative rolls, who won them, four privilege choices and six numbered steps.
  assert.equal(lines.length, 13);
  await act(async () => lines[7].props.onClick());
  assert(location.endsWith("revision=9"));
  assert(renderer!.root.findByProps({ "data-testid": "replay-draft-table" }));
});

const chronicleTexts = () =>
  renderer!.root
    .findAll((node) => node.type === "span" && node.props.className === "replay-chronicle__text")
    .map((node) => node.children.filter((child) => typeof child === "string").join(""));
const dieValues = (root: import("react-test-renderer").ReactTestInstance) =>
  root
    .findAll((node) => String(node.props.className ?? "").includes("die") && typeof node.props.value === "number")
    .map((die) => die.props.value as number);

test("draft privilege roll: both rolls, who won and the rights come before the first ban", async () => {
  draftReplayApi();
  await mount("/matches/replay-one/replay?revision=5");
  const strip = renderer!.root.findByProps({ "data-testid": "replay-draft-dice" });
  assert.deepEqual(dieValues(strip), [4, 5, 2, 4]);
  assert.equal(strip.props["data-winner"], "P1");
  const lines = chronicleTexts();
  const ban = lines.indexOf(translate("replay.draft.banned", { player: "Historical P1", hero: getHeroDisplayName("sans", "sans", "en") }));
  assert.deepEqual(lines.slice(0, ban), [
    translate("replay.rolls.rolled", { player: "Historical P1", sum: 9 }),
    translate("replay.rolls.rolled", { player: "Historical P2", sum: 6 }),
    translate("replay.rolls.winner", { player: "Historical P1", high: 9, low: 6 }),
    translate("replay.rolls.keptRight", { player: "Historical P1", right: translate("draftPrep.rightDraft") }),
    translate("replay.rolls.choice", { player: "Historical P1", choice: translate("draftPrep.sideFirst") }),
    translate("replay.rolls.choice", { player: "Historical P2", choice: translate("draftPrep.chooseRule") }),
    translate("replay.rolls.choice", { player: "Historical P2", choice: translate("ruleDeclarations.normalRule.name") }),
  ]);
  // The current lines are the second roll and the verdict it settled, at revision 5.
  const current = renderer!.root.findAll(
    (node) => node.type === "button" && node.props["data-current"] === "true",
  );
  assert.equal(current.length, 2);
  assert.equal(current[1].props["data-seat"], "P1");
  assert(JSON.stringify(renderer!.toJSON()).includes(translate("replay.rolls.winner", { player: "Historical P1", high: 9, low: 6 })));
  assert.deepEqual(dieValues(renderer!.root.findByProps({ className: "replay-chronicle" })).slice(0, 4), [4, 5, 2, 4]);
});

test("draft roll view: a tie shows as its own pair, and a re-roll starts a new one", () => {
  const tied: ReplayDraftEvent[] = [
    { revision: 4, type: "roll", player: "P1", dice: [3, 3] },
    { revision: 5, type: "roll", player: "P2", dice: [4, 2] },
    { revision: 6, type: "roll", player: "P1", dice: [6, 5] },
    { revision: 7, type: "roll", player: "P2", dice: [1, 1] },
  ];
  const draft = { legacy: false, startRevision: 3, events: tied };
  assert.deepEqual(replayDraftView(draft, 5).opening, { dice: { P1: [3, 3], P2: [4, 2] }, winner: null, tie: true });
  assert.equal(replayDraftView(draft, 5).privileges, null);
  assert.deepEqual(replayDraftView(draft, 6).opening, { dice: { P1: [6, 5], P2: null }, winner: null, tie: false });
  assert.deepEqual(replayDraftView(draft, 7).privileges?.rolls, { P1: 11, P2: 2 });
});

/** Standard/Classic: startGame asks P1, then each roll is its own revision; a tie re-asks P1. */
function initiativeReplayApi(tie: boolean) {
  const rolled = (revision: number, player: "P1" | "P2", dice: number[], index = 0) => ({
    type: "initiativeRolled", eventId: `${revision}:${index}`, player, dice, sum: dice[0] + dice[1],
  });
  const asked = (revision: number, player: "P1" | "P2", index: number) => ({
    type: "initiativeRollRequested", eventId: `${revision}:${index}`, rollId: `r${revision}`, player,
  });
  const revisions = [
    { revision: 1, events: [asked(1, "P1", 0)] },
    {
      revision: 2,
      events: [
        { type: "rollResolved", eventId: "2:0", rollId: "r1", rollKind: "initiativeRoll", rollerPlayerId: "P1", dice: [2, 4], total: 6 },
        rolled(2, "P1", [2, 4], 1),
        asked(2, "P2", 2),
      ],
    },
    tie
      ? { revision: 3, events: [rolled(3, "P2", [3, 3]), asked(3, "P1", 1)] }
      : {
          revision: 3,
          events: [
            rolled(3, "P2", [1, 1]),
            { type: "initiativeResolved", eventId: "3:1", winner: "P1", P1sum: 6, P2sum: 2 },
            { type: "placementStarted", eventId: "3:2", placementFirstPlayer: "P1" },
          ],
        },
    { revision: 4, events: [{ type: "battleStarted", eventId: "4:0", startingUnitId: "a", startingPlayer: "P1" }] },
  ];
  replayApi.getMetadata = async () => ({
    ...metadata,
    gameMode: "standard",
    timeline: [1, 2, 3, 4].map((revision) => ({ ...metadata.timeline[0], revision })),
  });
  replayApi.getEvents = async () => ({ matchId: metadata.matchId, units: [], revisions: revisions as never });
}

test("battle initiative: both rolls over the board, who goes first, in the chronicle with names", async () => {
  initiativeReplayApi(false);
  // Seeks, as a jump: a step forward would also play the events as effects.
  const seek = (revision: number) =>
    act(async () => navigate(`/matches/replay-one/replay?revision=${revision}`));
  await mount("/matches/replay-one/replay?revision=1");
  assert.equal(renderer!.root.findAllByProps({ "data-testid": "replay-initiative-dice" }).length, 0);
  await seek(2);
  let strip = renderer!.root.findByProps({ "data-testid": "replay-initiative-dice" });
  assert.deepEqual(dieValues(strip), [2, 4]);
  await seek(3);
  strip = renderer!.root.findByProps({ "data-testid": "replay-initiative-dice" });
  assert.deepEqual(dieValues(strip), [2, 4, 1, 1]);
  assert.equal(strip.props["data-winner"], "P1");
  assert(JSON.stringify(strip.findByProps({ "data-testid": "replay-initiative-dice-verdict" }).children).includes(
    translate("replay.rolls.winner", { player: "Historical P1", high: 6, low: 2 }),
  ));
  const lines = chronicleTexts();
  assert.deepEqual(lines.slice(0, 3), [
    translate("replay.rolls.rolled", { player: "Historical P1", sum: 6 }),
    translate("replay.rolls.rolled", { player: "Historical P2", sum: 2 }),
    `${translate("replay.rolls.winner", { player: "Historical P1", high: 6, low: 2 })} · ${translate(
      "draftPrep.settledPlacement",
      { player: "Historical P1" },
    )}`,
  ]);
  // Neither the roll requests nor the raw roll result repeat the dice as extra lines.
  assert(!lines.some((line) => /Initiative roll requested|rolled Initiative roll/.test(line)));
  // Once the battle begins the roll is history: the board stands alone.
  await seek(4);
  assert.equal(renderer!.root.findAllByProps({ "data-testid": "replay-initiative-dice" }).length, 0);
});

test("battle initiative: a tie is shown and P1 rolls again", async () => {
  initiativeReplayApi(true);
  await mount("/matches/replay-one/replay?revision=3");
  const strip = renderer!.root.findByProps({ "data-testid": "replay-initiative-dice" });
  assert.deepEqual(dieValues(strip), [2, 4, 3, 3]);
  assert.equal(strip.props["data-winner"], undefined);
  assert(chronicleTexts().includes(translate("draftPrep.tie", { value: 6 })));
});
test("metadata decoder accepts the draft timeline and older servers without it", () => {
  const raw = JSON.parse(JSON.stringify(draftMetadata));
  assert.deepEqual(parseReplayMetadata(raw).draft, draftMetadata.draft);
  delete raw.draft;
  assert.equal(parseReplayMetadata(raw).draft, null);
  raw.draft = { legacy: false, startRevision: 3, events: [{ revision: 9, type: "ban", player: "P3" }] };
  assert.throws(() => parseReplayMetadata(raw));
});

test("play walks the timeline at the chosen speed, pause stops it, Space toggles", async () => {
  await mount();
  const speed4 = renderer!.root.find(
    (node) => node.type === "button" && node.props["aria-pressed"] !== undefined && node.children.includes("4×"),
  );
  await act(async () => speed4.props.onClick());
  const play = () => renderer!.root.findByProps({ className: "replay-play" });
  assert.equal(play().props["aria-label"], translate("replay.player.play"));
  await act(async () => play().props.onClick());
  assert.equal(play().props["aria-label"], translate("replay.player.pause"));
  // act() flushes updates when its callback ends, so time passes in short slices.
  for (let slice = 0; slice < 12; slice += 1)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
  // Quiet steps at 4× rest about 110 ms each: the whole short match has played.
  assert.equal(shownRevision(), 4);
  assert.equal(play().props["aria-label"], translate("replay.player.play"), "stops at the end");
  assert(location.endsWith("revision=4"));
  // Play at the end starts over; pause holds the position.
  await act(async () => play().props.onClick());
  assert.equal(shownRevision(), 0);
  await act(async () => play().props.onClick());
  for (let slice = 0; slice < 5; slice += 1)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
  assert.equal(shownRevision(), 0);
  const keydown = (key: string) =>
    window.dispatchEvent(Object.assign(new Event("keydown"), { key, preventDefault() {} }));
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    await act(async () => {
      keydown(" ");
    });
    assert.equal(play().props["aria-label"], translate("replay.player.pause"));
  }
});

test("public events fill the chronicle with rolls in the players' dice and a chronicle line seeks", async () => {
  replayApi.getMetadata = async () => ({
    ...metadata,
    participants: metadata.participants.map((p) => ({ ...p, dice: p.seat === "P1" ? "bone" : null })),
  });
  replayApi.getEvents = async () => ({
    matchId: metadata.matchId,
    units: [
      { id: "a", owner: "P1", class: "knight" },
      { id: "b", owner: "P2", class: "archer" },
    ],
    revisions: [
      {
        revision: 2,
        events: [
          {
            type: "attackResolved",
            eventId: "2:0",
            attackerId: "a",
            defenderId: "b",
            attackerRoll: { dice: [6, 5], sum: 11 },
            defenderRoll: { dice: [3, 4], sum: 7 },
            hit: true,
          } as never,
        ],
      },
    ],
  });
  await mount();
  const lines = renderer!.root.findAll(
    (node) => node.type === "button" && String(node.props.className).includes("replay-chronicle__line"),
  );
  assert.equal(lines.length, 1);
  assert.equal(lines[0].props["data-future"], "true");
  const dice = renderer!.root.findAll(
    (node) => String(node.props.className ?? "").includes("replay-chronicle__die") && node.props.value !== undefined,
  );
  assert.deepEqual(
    dice.map((die) => [die.props.value, die.props.dice]),
    [
      [6, "bone"],
      [5, "bone"],
      [3, null],
      [4, null],
    ],
  );
  await act(async () => lines[0].props.onClick());
  assert.equal(shownRevision(), 2);
  assert(location.endsWith("revision=2"));
});

test("events that fail to load leave the replay navigable", async () => {
  replayApi.getEvents = async () => {
    throw new ApiError("REPLAY_UNAVAILABLE", 503);
  };
  await mount();
  assert(text().includes(translate("replay.player.eventsUnavailable")));
  await click("next");
  assert.equal(shownRevision(), 1);
});

test("events decoder keeps order and identity and rejects malformed logs", () => {
  const log = {
    matchId: "m",
    revisions: [{ revision: 3, events: [{ type: "unitDied", eventId: "3:0", unitId: "a" }] }],
    units: [{ id: "a", owner: "P1", class: "knight", heroId: "guts" }],
  };
  assert.deepEqual(parseReplayEvents(log), log);
  assert.throws(
    () => parseReplayEvents({ ...log, revisions: [...log.revisions, ...log.revisions] }),
    /INVALID_RESPONSE/,
  );
  assert.throws(
    () => parseReplayEvents({ ...log, revisions: [{ revision: 4, events: [{ type: "x" }] }] }),
    /INVALID_RESPONSE/,
  );
});
