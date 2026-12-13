import type { CosmeticKind } from "rules";

/**
 * What earns essence besides the Shop's opposite: daily tasks, achievements and rating peaks.
 * Everything here is a pure function of a player's finished matches and established ratings,
 * so progress is never stored; only what was paid (the essence ledger) and the day's reroll are.
 */

/** One finished match as one player saw it. */
export interface PlayedMatch {
  outcome: "WIN" | "LOSS" | "DRAW" | null;
  isRated: boolean;
  /** The bot in the other seat, or null against a player. */
  bot: string | null;
  gameMode: string;
  finishedAt: Date;
  /** Heroes of the player's own squad. */
  heroes: string[];
  /** How the match ended, e.g. "chessMutualKingDefeat" for a mutual king defeat (a draw). */
  finishReason: string | null;
}

const won = (match: PlayedMatch) => match.outcome === "WIN";
const versusPlayer = (match: PlayedMatch) => match.bot === null;

/* ------------------------------------------------------------------ daily tasks */

export const DAILY_TIERS = ["easy", "medium", "hard"] as const;
export type DailyTier = (typeof DAILY_TIERS)[number];
/** One task per tier, 100 essence a day in all. */
export const DAILY_REWARDS: Record<DailyTier, number> = { easy: 25, medium: 35, hard: 40 };

export interface DailyTaskDefinition {
  id: string;
  tier: DailyTier;
  target: number;
  counts: (match: PlayedMatch) => boolean;
}

export const DAILY_TASKS: readonly DailyTaskDefinition[] = [
  { id: "play-3", tier: "easy", target: 3, counts: () => true },
  { id: "beat-bot", tier: "easy", target: 1, counts: (m) => won(m) && m.bot !== null },
  { id: "play-classic", tier: "easy", target: 1, counts: (m) => m.gameMode === "classic" },
  { id: "win-1", tier: "medium", target: 1, counts: won },
  { id: "play-draft-2", tier: "medium", target: 2, counts: (m) => m.gameMode === "draft" },
  { id: "play-rated", tier: "medium", target: 1, counts: (m) => m.isRated },
  { id: "win-2", tier: "hard", target: 2, counts: won },
  { id: "win-rated", tier: "hard", target: 1, counts: (m) => won(m) && m.isRated },
  {
    id: "beat-sorcerer",
    tier: "hard",
    target: 1,
    counts: (m) => won(m) && (m.bot === "sorcerer" || m.bot === "archmage"),
  },
];

export const DAY_MS = 24 * 60 * 60 * 1000;
export const utcDay = (at: number) =>
  new Date(Math.floor(at / DAY_MS) * DAY_MS).toISOString().slice(0, 10);
export const dayStart = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** A small stable hash, so a player's tasks for a day are dealt the same way every time. */
function hash(text: string): number {
  let state = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    state ^= text.charCodeAt(index);
    state = Math.imul(state, 0x01000193) >>> 0;
  }
  return state;
}

export interface DailyReroll {
  tier: DailyTier;
  taskId: string;
  createdAt: Date;
}

export interface DealtTask {
  task: DailyTaskDefinition;
  /** Matches finished before this do not count: a rerolled task starts from its reroll. */
  countsFrom: number;
  rerolled: boolean;
}

/** The day's three tasks, one per tier, with the reroll (if any) in place of its tier's task. */
export function dealDailyTasks(
  userId: string,
  day: string,
  reroll: DailyReroll | null,
): DealtTask[] {
  return DAILY_TIERS.map((tier) => {
    const pool = DAILY_TASKS.filter((task) => task.tier === tier);
    if (reroll?.tier === tier) {
      const task = pool.find((entry) => entry.id === reroll.taskId);
      if (task) return { task, countsFrom: reroll.createdAt.getTime(), rerolled: true };
    }
    return {
      task: pool[hash(`${userId}:${day}:${tier}`) % pool.length]!,
      countsFrom: dayStart(day),
      rerolled: false,
    };
  });
}

/** The task a reroll puts in place of `current`: another of the same tier, never the same one. */
export function rerollTask(
  userId: string,
  day: string,
  current: DailyTaskDefinition,
): DailyTaskDefinition {
  const others = DAILY_TASKS.filter((task) => task.tier === current.tier && task.id !== current.id);
  return others[hash(`${userId}:${day}:reroll`) % others.length]!;
}

export function dailyProgress(
  dealt: DealtTask,
  day: string,
  matches: readonly PlayedMatch[],
): number {
  const end = dayStart(day) + DAY_MS;
  const count = matches.filter((match) => {
    const at = match.finishedAt.getTime();
    return at >= dealt.countsFrom && at < end && dealt.task.counts(match);
  }).length;
  return Math.min(count, dealt.task.target);
}

/* ------------------------------------------------------------------ achievements */

export interface PlayerRecord {
  matchesVersusPlayers: number;
  winsVersusPlayers: number;
  ratedWins: number;
  draftWins: number;
  botWins: Record<"apprentice" | "sorcerer" | "archmage", number>;
  /** Distinct heroes the player has won with. */
  heroesWonWith: number;
  /** Highest rating reached after calibration, in any mode; null before calibration ends. */
  peakRating: number | null;
  /** Draws by mutual king defeat. */
  stalemates: number;
  /** Losses to the apprentice bot. */
  apprenticeLosses: number;
  /** The longest run of wins in a row with one hero in every winning squad. */
  bestHeroStreak: number;
  /** Secret achievements recorded live (a third double, a silent win, a tapped rune...). */
  secrets: ReadonlySet<string>;
  /** A shop purchase once left the purse at exactly zero. */
  spentToZero: boolean;
}

/** Extra facts for the record that match history alone does not hold. */
export interface RecordExtras {
  secrets?: ReadonlySet<string>;
  spentToZero?: boolean;
}

export function playerRecord(
  matches: readonly PlayedMatch[],
  peakRating: number | null,
  extras: RecordExtras = {},
): PlayerRecord {
  const heroes = new Set<string>();
  const record: PlayerRecord = {
    matchesVersusPlayers: 0,
    winsVersusPlayers: 0,
    ratedWins: 0,
    draftWins: 0,
    botWins: { apprentice: 0, sorcerer: 0, archmage: 0 },
    heroesWonWith: 0,
    peakRating,
    stalemates: 0,
    apprenticeLosses: 0,
    bestHeroStreak: 0,
    secrets: extras.secrets ?? new Set(),
    spentToZero: extras.spentToZero ?? false,
  };
  let streaks = new Map<string, number>();
  for (const match of [...matches].sort(
    (a, b) => a.finishedAt.getTime() - b.finishedAt.getTime(),
  )) {
    const next = new Map<string, number>();
    if (won(match))
      for (const hero of new Set(match.heroes)) {
        const run = (streaks.get(hero) ?? 0) + 1;
        next.set(hero, run);
        record.bestHeroStreak = Math.max(record.bestHeroStreak, run);
      }
    streaks = next;
  }
  for (const match of matches) {
    if (match.finishReason === "chessMutualKingDefeat" && match.outcome === "DRAW")
      record.stalemates += 1;
    if (match.bot === "apprentice" && match.outcome === "LOSS") record.apprenticeLosses += 1;
    if (versusPlayer(match)) record.matchesVersusPlayers += 1;
    if (!won(match)) continue;
    if (versusPlayer(match)) record.winsVersusPlayers += 1;
    if (match.isRated) record.ratedWins += 1;
    if (match.gameMode === "draft") record.draftWins += 1;
    if (match.bot === "apprentice" || match.bot === "sorcerer" || match.bot === "archmage")
      record.botWins[match.bot] += 1;
    for (const hero of match.heroes) heroes.add(hero);
  }
  record.heroesWonWith = heroes.size;
  return record;
}

export const ACHIEVEMENT_CATEGORIES = ["victories", "bots", "heroes", "ranks", "secrets"] as const;
export type AchievementCategory = (typeof ACHIEVEMENT_CATEGORIES)[number];

export interface AchievementDefinition {
  id: string;
  category: AchievementCategory;
  target: number;
  essence: number;
  item?: { kind: CosmeticKind; id: string };
  measure: (record: PlayerRecord) => number;
  /** Hidden in the book, condition and reward alike, until it is complete. */
  secret?: boolean;
}

/** Secrets the client reports (it alone sees the tap or the hour); worth little, verified by no one. */
export const REPORTED_SECRETS = [
  "sigil-knock",
  "hidden-scroll",
  "insomnia",
  "void-clicks",
] as const;
/** Secrets the server records from the live match. */
export const LIVE_SECRETS = ["three-doubles", "silent-victory", "good-loser"] as const;
export type SecretId = (typeof REPORTED_SECRETS)[number] | (typeof LIVE_SECRETS)[number];
const unlocked = (id: SecretId) => (record: PlayerRecord) => (record.secrets.has(id) ? 1 : 0);
const secret = (
  id: string,
  essence: number,
  measure: (record: PlayerRecord) => number,
  item?: { kind: CosmeticKind; id: string },
  target = 1,
): AchievementDefinition => ({
  id,
  category: "secrets",
  target,
  essence,
  measure,
  secret: true,
  ...(item ? { item } : {}),
});

const peak = (record: PlayerRecord) => Math.floor(record.peakRating ?? 0);

/**
 * The book of deeds. Every `achievement` cosmetic in the rules unlock table is the reward of
 * exactly one entry here (a test checks it), so no item is left with no way to earn it.
 * Rank entries pay for the first time a rating reaches the tier, after calibration, in any mode.
 */
export const ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    id: "first-blood",
    category: "victories",
    target: 1,
    essence: 150,
    measure: (r) => r.ratedWins,
  },
  {
    id: "ten-victories",
    category: "victories",
    target: 10,
    essence: 300,
    item: { kind: "dice", id: "blood-iron" },
    measure: (r) => r.winsVersusPlayers,
  },
  {
    id: "hundred-duels",
    category: "victories",
    target: 100,
    essence: 500,
    item: { kind: "title", id: "iron-oath" },
    measure: (r) => r.matchesVersusPlayers,
  },
  {
    id: "fifty-rated-wins",
    category: "victories",
    target: 50,
    essence: 800,
    item: { kind: "frame", id: "blood-iron" },
    measure: (r) => r.ratedWins,
  },
  {
    id: "draft-master",
    category: "victories",
    target: 10,
    essence: 400,
    item: { kind: "title", id: "ash-walker" },
    measure: (r) => r.draftWins,
  },
  {
    id: "apprentice-bested",
    category: "bots",
    target: 1,
    essence: 100,
    measure: (r) => r.botWins.apprentice,
  },
  {
    id: "sorcerer-bested",
    category: "bots",
    target: 1,
    essence: 200,
    item: { kind: "backdrop", id: "serpent-marsh" },
    measure: (r) => r.botWins.sorcerer,
  },
  {
    id: "archmage-shadow",
    category: "bots",
    target: 1,
    essence: 300,
    item: { kind: "seal", id: "crimson-star" },
    measure: (r) => r.botWins.archmage,
  },
  {
    id: "dragon-hunter",
    category: "bots",
    target: 10,
    essence: 600,
    item: { kind: "title", id: "dragon-hunter" },
    measure: (r) => r.botWins.archmage,
  },
  {
    id: "squad-scholar",
    category: "heroes",
    target: 12,
    essence: 400,
    measure: (r) => r.heroesWonWith,
  },
  {
    id: "squad-master",
    category: "heroes",
    target: 24,
    essence: 600,
    item: { kind: "dice", id: "moonsilver" },
    measure: (r) => r.heroesWonWith,
  },
  { id: "rank-full", category: "ranks", target: 1100, essence: 200, measure: peak },
  {
    id: "rank-eclipse",
    category: "ranks",
    target: 1600,
    essence: 600,
    item: { kind: "backdrop", id: "moon-sanctum" },
    measure: peak,
  },
  {
    id: "rank-black-moon",
    category: "ranks",
    target: 1750,
    essence: 900,
    item: { kind: "title", id: "voice-of-the-arcane" },
    measure: peak,
  },
  {
    id: "rank-nova",
    category: "ranks",
    target: 1850,
    essence: 1200,
    item: { kind: "seal", id: "sovereign-sun" },
    measure: peak,
  },
  {
    id: "rank-destiny",
    category: "ranks",
    target: 2000,
    essence: 2000,
    item: { kind: "frame", id: "arcane" },
    measure: peak,
  },
  secret("sigil-knock", 50, unlocked("sigil-knock"), { kind: "title", id: "knocker-at-the-seal" }),
  secret("hidden-scroll", 75, unlocked("hidden-scroll")),
  secret("insomnia", 50, unlocked("insomnia"), { kind: "title", id: "night-watch" }),
  secret("void-clicks", 50, unlocked("void-clicks")),
  secret("empty-pocket", 100, (r) => (r.spentToZero ? 1 : 0)),
  secret("three-doubles", 150, unlocked("three-doubles")),
  secret("silent-victory", 150, unlocked("silent-victory")),
  secret("stalemate", 200, (r) => r.stalemates),
  secret("apprentice-triumphs", 50, (r) => r.apprenticeLosses),
  secret("hero-devotee", 300, (r) => r.bestHeroStreak, undefined, 5),
  secret("good-loser", 100, unlocked("good-loser")),
];

/* ------------------------------------------------------------------ rating peak */

/**
 * Essence for the best rating reached, tier by tier: every step of rating inside a tier pays that
 * tier's amount, and entering the lower tiers pays a bonus (from Повня up the rank achievements
 * pay for entering instead). A player calibrated at 1100 is paid at once for everything below.
 */
export interface RatingPeakTier {
  from: number;
  /** Rating between paid marks inside the tier. */
  step: number;
  /** Paid at each mark: every `step` above `from`. */
  perStep: number;
  /** Paid once for reaching `from`. */
  entry: number;
}
export const RATING_PEAK_TIERS: readonly RatingPeakTier[] = [
  { from: 0, step: 100, perStep: 10, entry: 0 }, // Тінь
  { from: 350, step: 100, perStep: 15, entry: 50 }, // Серп
  { from: 700, step: 100, perStep: 20, entry: 100 }, // Половина
  { from: 1100, step: 100, perStep: 30, entry: 0 }, // Повня
  { from: 1600, step: 50, perStep: 40, entry: 0 }, // Затемнення
  { from: 1750, step: 50, perStep: 50, entry: 0 }, // Чорний місяць
  { from: 1850, step: 50, perStep: 60, entry: 0 }, // Нова
  { from: 2000, step: 50, perStep: 75, entry: 0 }, // Доля
];

/** Ratings count once a mode has this many rated games, as on the leaderboard. */
export const CALIBRATION_GAMES = 5;

/** Everything a best rating of `peakRating` has earned, in total; 0 before calibration. */
export function ratingPeakTarget(peakRating: number | null): number {
  if (peakRating === null) return 0;
  const peak = Math.floor(peakRating);
  let total = 0;
  RATING_PEAK_TIERS.forEach((tier, index) => {
    if (peak < tier.from) return;
    const top = Math.min(peak, (RATING_PEAK_TIERS[index + 1]?.from ?? Infinity) - 1);
    // Marks at from + step, from + 2 step, ...; reaching `from` itself pays the entry bonus.
    const first = tier.from + tier.step;
    const marks = top >= first ? Math.floor((top - first) / tier.step) + 1 : 0;
    total += tier.entry + marks * tier.perStep;
  });
  return total;
}

/* ------------------------------------------------------------------ wins */

/** Essence for a win over a player (never a bot), for the first wins of each UTC day. */
export const WIN_BONUS = 20;
export const WIN_BONUS_DAILY_CAP = 5;

/** How many of the day's wins are paid, given that day's finished matches. */
export function paidWins(matchesToday: readonly PlayedMatch[]): number {
  return Math.min(
    matchesToday.filter((match) => won(match) && versusPlayer(match)).length,
    WIN_BONUS_DAILY_CAP,
  );
}
