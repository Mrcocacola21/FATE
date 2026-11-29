import { gameModeSchema, matchTypeSchema } from "./validation/commonSchemas";
// packages/server/src/schemas.ts

import { z } from "zod";
import { LobbyNameSchema } from "./lobby/metadata";
import { LOKI_LAUGHT_OPTION_IDS, RULE_DECLARATION_IDS, STICKER_IDS } from "rules";
import { TestRoomCommandMessageSchema } from "./testRoom/schemas";
import { CHAT_CHANNELS, CHAT_REPORT_COMMENT_MAX, CHAT_REPORT_REASONS, QUICK_PHRASES } from "./chat/roomChat";

export const PlayerIdSchema = z.union([z.literal("P1"), z.literal("P2")]);
export const MatchTypeSchema = matchTypeSchema;
export const GameModeIdSchema = gameModeSchema;
export const RoleSchema = z.union([z.literal("P1"), z.literal("P2"), z.literal("spectator")]);

export const CoordSchema = z.object({
  col: z.number().int(),
  row: z.number().int(),
});

export const MoveModeSchema = z.union([
  z.literal("normal"),
  z.literal("spearman"),
  z.literal("rider"),
  z.literal("knight"),
  z.literal("archer"),
  z.literal("trickster"),
  z.literal("assassin"),
  z.literal("berserker"),
]);

const RuleDeclarationIdSchema = z.enum([
  "normal_rule",
  "court",
  "chess_party",
  "moon_game",
  "advantage_game",
]);

export const CreateGameBodySchema = z.object({
  lobbyName: LobbyNameSchema.optional(),
  seed: z.number().int().optional(),
  arenaId: z.string().optional(),
  roomMode: z.enum(["normal", "test"]).optional(),
  matchType: MatchTypeSchema.optional(),
  gameMode: GameModeIdSchema.optional(),
  debugToken: z.string().min(1).max(512).optional(),
});

export const FigureSetSelectionSchema = z
  .object({
    assassin: z.string(),
    archer: z.string(),
    berserker: z.string(),
    rider: z.string(),
    spearman: z.string(),
    trickster: z.string(),
    knight: z.string(),
  })
  .partial();

const ResolveRollChoiceSchema = z.union([
  z.object({ type: z.literal("resolveReactionChoice"), choice: z.enum(["attack", "pass"]), targetId: z.string().optional() }).strict(),
  z.object({ type: z.literal("reactionDropDestination"), position: CoordSchema }).strict(),
  z.literal("auto"),
  z.literal("roll"),
  z.literal("skip"),
  z.literal("activate"),
  z.literal("decoy"),
  z.literal("falseTrailExplode"),
  z.literal("falseTrailRemove"),
  z.object({
    type: z.literal("intimidatePush"),
    to: CoordSchema,
  }),
  z.object({
    type: z.literal("placeStakes"),
    positions: z.array(CoordSchema).length(3),
  }),
  z.object({
    type: z.literal("forestTarget"),
    center: CoordSchema,
  }),
  z.object({
    type: z.literal("forestMoveDestination"),
    position: CoordSchema,
  }),
  z.object({
    type: z.literal("riverBoatNoPassenger"),
  }),
  z.object({
    type: z.literal("chikatiloPlace"),
    position: CoordSchema,
  }),
  z.object({
    type: z.literal("groznyTyrantOption"),
    mode: z.union([z.literal("normal"), z.literal("invadeTime")]),
  }),
  z.object({
    type: z.literal("groznyTyrantAlly"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("groznyTyrantAttackCell"),
    mode: z.union([z.literal("normal"), z.literal("invadeTime")]),
    targetId: z.string().min(1),
    position: CoordSchema,
  }),
  z.object({
    type: z.literal("lechyGuideTravelerPlace"),
    position: CoordSchema,
  }),
  z.object({
    type: z.literal("jebeKhansShooterTarget"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.enum(["hassanTrueEnemyTarget", "sansLastAttackTarget"]),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("mongolChargeAllyAttackTarget"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("hassanAssassinOrderPick"),
    unitIds: z.array(z.string().min(1)).length(2),
  }),
  z.object({
    type: z.literal("asgoreSoulParadePatienceTarget"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("asgoreSoulParadePerseveranceTarget"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("asgoreSoulParadeJusticeTarget"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("asgoreSoulParadeIntegrityDestination"),
    position: CoordSchema,
  }),
  z.object({
    type: z.literal("lokiLaughtOption"),
    option: z.enum(LOKI_LAUGHT_OPTION_IDS),
  }),
  z.object({
    type: z.literal("lokiChickenTarget"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("lokiMindControlEnemy"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("lokiMindControlTarget"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("lokiSpinAbility"),
    abilityId: z.string().min(1),
  }),
  z.object({
    type: z.literal("gutsBerserkAttackMode"),
    mode: z.union([z.literal("single"), z.literal("aoe")]),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("friskPacifismOption"),
    option: z.union([
      z.literal("hugs"),
      z.literal("childsCry"),
      z.literal("warmWords"),
      z.literal("powerOfFriendship"),
    ]),
  }),
  z.object({
    type: z.literal("friskPacifismHugsTarget"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("friskWarmWordsTarget"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("friskGenocideOption"),
    option: z.union([
      z.literal("substitution"),
      z.literal("keenEye"),
      z.literal("precisionStrike"),
    ]),
  }),
  z.object({
    type: z.literal("friskKeenEyeTarget"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("friskPrecisionStrikeTarget"),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("papyrusBoneChoice"),
    boneType: z.union([z.literal("blue"), z.literal("orange")]),
  }),
  z.object({
    type: z.literal("femtoDivineMoveDestination"),
    position: CoordSchema,
  }),
  z.object({
    type: z.literal("odinSleipnirDestination"),
    position: CoordSchema,
  }),
  z.object({
    type: z.literal("chargedImpulseTarget"),
    position: CoordSchema,
    axis: z.enum(["row", "col", "diagMain", "diagAnti"]).optional(),
  }),
  z.object({
    type: z.literal("donMadDelusionDirection"),
    direction: CoordSchema,
  }),
  z.object({
    type: z.literal("donSorrowfulMove"),
    destination: CoordSchema,
  }),
  z.object({
    type: z.literal("donWindmillsReposition"),
    destination: CoordSchema,
  }),
  z.object({
    type: z.literal("chooseRuleDeclaration"),
    ruleId: RuleDeclarationIdSchema,
  }),
  z.object({
    type: z.literal("ruleThreshold"),
    threshold: z.number().int(),
  }),
  z.object({
    type: z.literal("ruleUnit"),
    unitId: z.string().min(1),
  }),
  z.object({
    type: z.literal("ruleCell"),
    position: CoordSchema,
  }),
  z.object({
    type: z.literal("ruleCharge"),
    abilityId: z.string().min(1),
  }),
  z.literal("elCidDuelistContinue"),
  z.literal("elCidDuelistStop"),
]);

const LokiLaughOptionIdSchema = z.enum(LOKI_LAUGHT_OPTION_IDS);

const UseAbilityActionSchema = z.object({
  type: z.literal("useAbility"),
  unitId: z.string(),
  abilityId: z.string(),
  payload: z.unknown().optional(),
});

const WindmillsPayloadSchema = z.union([
  z.object({ targetUnitId: z.string().min(1) }).passthrough(),
  // Compatibility for commands created by clients predating targetUnitId.
  z.object({ targetId: z.string().min(1) }).passthrough(),
]);

const MettatonLaserPayloadSchema = z
  .object({
    target: CoordSchema,
  })
  .passthrough();

export const GameActionSchema = z
  .discriminatedUnion("type", [
    z.object({ type: z.literal("rollInitiative") }),
    z.object({ type: z.literal("chooseArena"), arenaId: z.string() }),
    z.object({ type: z.literal("lobbyInit"), host: PlayerIdSchema }),
    z.object({
      type: z.literal("setReady"),
      player: PlayerIdSchema,
      ready: z.boolean(),
    }),
    z.object({ type: z.literal("startGame") }),
    z.object({
      type: z.literal("placeUnit"),
      unitId: z.string(),
      position: CoordSchema,
    }),
    z.object({ type: z.literal("move"), unitId: z.string(), to: CoordSchema }),
    z.object({
      type: z.literal("requestMoveOptions"),
      unitId: z.string(),
      mode: MoveModeSchema.optional(),
    }),
    z.object({
      type: z.literal("attack"),
      attackerId: z.string(),
      defenderId: z.string(),
      defenderIds: z.array(z.string()).min(1).max(2).optional(),
      defenderUseBerserkAutoDefense: z.boolean().optional(),
    }),
    z.object({ type: z.literal("enterStealth"), unitId: z.string() }),
    z.object({
      type: z.literal("searchStealth"),
      unitId: z.string(),
      mode: z.union([z.literal("action"), z.literal("move")]),
    }),
    UseAbilityActionSchema,
    z.object({
      type: z.literal("resolvePendingRoll"),
      pendingRollId: z.string().min(1),
      choice: ResolveRollChoiceSchema.optional(),
      player: PlayerIdSchema.optional(),
    }),
    z.object({ type: z.literal("endTurn") }),
    z.object({ type: z.literal("unitStartTurn"), unitId: z.string() }),
  ])
  .superRefine((action, ctx) => {
    if (action.type === "useAbility" && action.abilityId === "mettatonLaser") {
      if (!MettatonLaserPayloadSchema.safeParse(action.payload).success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["payload", "target"],
          message: "Mettaton Laser requires a target line endpoint",
        });
      }
      return;
    }
    if (action.type === "useAbility" && action.abilityId === "donKihoteWindmills") {
      if (!WindmillsPayloadSchema.safeParse(action.payload).success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["payload", "targetUnitId"],
          message: "Windmills requires a target unit",
        });
      }
      return;
    }
    if (action.type === "useAbility" && action.abilityId === "lucheDivineRay") {
      const parsed = z
        .object({
          mode: z.union([z.literal("line"), z.literal("aroundSelf")]),
        })
        .passthrough()
        .safeParse(action.payload);
      if (!parsed.success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["payload", "mode"],
          message: "Invalid Light Ray mode",
        });
      }
      return;
    }
    if (
      action.type !== "useAbility" ||
      action.abilityId !== "lokiLaught" ||
      action.payload === undefined
    ) {
      return;
    }
    const parsed = z.object({ optionId: LokiLaughOptionIdSchema }).safeParse(action.payload);
    if (!parsed.success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["payload", "optionId"],
        message: "Invalid Loki's Laugh option",
      });
    }
  });

export type GameActionInput = z.infer<typeof GameActionSchema>;

export const JoinRoomMessageSchema = z.object({
  lobbyName: LobbyNameSchema.optional(),
  gameMode: GameModeIdSchema.optional(),
  type: z.literal("joinRoom"),
  mode: z.union([z.literal("create"), z.literal("join")]),
  roomId: z.string().min(1).optional(),
  role: RoleSchema,
  accessToken: z.string().min(1).max(8192).optional(),
  name: z.string().min(1).optional(),
  figureSet: FigureSetSelectionSchema.optional(),
  resumeToken: z.string().min(1).optional(),
  roomMode: z.enum(["normal", "test"]).optional(),
  matchType: MatchTypeSchema.optional(),
  debugToken: z.string().min(1).max(512).optional(),
});

export const ActionMessageSchema = z.object({
  type: z.literal("action"),
  action: GameActionSchema,
});

export const RequestMoveOptionsMessageSchema = z.object({
  type: z.literal("requestMoveOptions"),
  unitId: z.string(),
  mode: MoveModeSchema.optional(),
});

export const SetReadyMessageSchema = z.object({
  type: z.literal("setReady"),
  ready: z.boolean(),
});

export const StartGameMessageSchema = z.object({
  type: z.literal("startGame"),
});

export const SetGameModeMessageSchema = z.object({
  type: z.literal("setGameMode"),
  mode: z.string().min(1),
});

export const DraftBanHeroMessageSchema = z.object({
  type: z.literal("draftBanHero"),
  heroId: z.string().min(1),
});

export const DraftPickHeroMessageSchema = z.object({
  type: z.literal("draftPickHero"),
  heroId: z.string().min(1),
});

/** Pre-ban draft steps; the server rolls the dice for a roll. */
export const DraftChoiceMessageSchema = z.object({
  type: z.literal("draftChoice"),
  choice: z.discriminatedUnion("type", [
    z.object({ type: z.literal("roll") }).strict(),
    z.object({ type: z.literal("chooseRight"), right: z.enum(["draft", "field"]) }).strict(),
    z.object({ type: z.literal("chooseDraftSide"), side: z.enum(["first", "last"]) }).strict(),
    z.object({ type: z.literal("chooseFieldSide"), side: z.enum(["placeFirst", "chooseRule"]) }).strict(),
    z.object({ type: z.literal("chooseRule"), ruleId: z.enum(RULE_DECLARATION_IDS) }).strict(),
  ]),
});

export const ResolvePendingRollMessageSchema = z.object({
  type: z.literal("resolvePendingRoll"),
  pendingRollId: z.string().min(1),
  choice: ResolveRollChoiceSchema.optional(),
});

export const LeaveRoomMessageSchema = z.object({
  type: z.literal("leaveRoom"),
});

export const SwitchRoleMessageSchema = z.object({
  type: z.literal("switchRole"),
  role: RoleSchema,
  accessToken: z.string().min(1).max(8192).optional(),
});

// Pong messages
export const PongJoinMessageSchema = z.object({
  type: z.literal("pongJoin"),
  roomId: z.string().min(1),
  role: RoleSchema,
  name: z.string().min(1).optional(),
});

export const PongInputMessageSchema = z.object({
  type: z.literal("pongInput"),
  dir: z.union([z.literal("up"), z.literal("down"), z.literal("stop")]),
});

export const PongStartMessageSchema = z.object({ type: z.literal("pongStart") });

export const PongResetMessageSchema = z.object({ type: z.literal("pongReset") });

/** Length is checked after normalization; this bound only keeps junk out of the parser. */
export const ChatSendMessageSchema = z.object({
  type: z.literal("chatSend"),
  channel: z.enum(CHAT_CHANNELS),
  text: z.string().max(2000),
}).strict();
export const ChatQuickMessageSchema = z.object({
  type: z.literal("chatQuick"),
  channel: z.enum(CHAT_CHANNELS),
  phrase: z.enum(QUICK_PHRASES),
}).strict();
/** A sticker instead of words; the set is fixed, so it needs no moderation. */
export const ChatStickerMessageSchema = z.object({
  type: z.literal("chatSticker"),
  channel: z.enum(CHAT_CHANNELS),
  sticker: z.enum(STICKER_IDS),
}).strict();

/** Reports a room chat message the sender can see; the server copies it with what came before. */
export const ChatReportMessageSchema = z.object({
  type: z.literal("chatReport"),
  messageId: z.string().uuid(),
  reason: z.enum(CHAT_REPORT_REASONS),
  comment: z.string().max(CHAT_REPORT_COMMENT_MAX * 4).optional(),
}).strict();

/** Blocks the author of a room chat message without the client knowing who that account is. */
export const ChatBlockMessageSchema = z.object({
  type: z.literal("chatBlock"),
  messageId: z.string().uuid(),
}).strict();

export const ClientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("matchmakingSubscribe"), accessToken: z.string().min(1).max(8192), requestId: z.string().min(1).max(100) }).strict(),
  z.object({ type: z.literal("matchmakingUnsubscribe") }).strict(),
  JoinRoomMessageSchema,
  ActionMessageSchema,
  RequestMoveOptionsMessageSchema,
  SetReadyMessageSchema,
  StartGameMessageSchema,
  SetGameModeMessageSchema,
  DraftBanHeroMessageSchema,
  DraftPickHeroMessageSchema,
  DraftChoiceMessageSchema,
  ResolvePendingRollMessageSchema,
  LeaveRoomMessageSchema,
  SwitchRoleMessageSchema,
  TestRoomCommandMessageSchema,
  PongJoinMessageSchema,
  PongInputMessageSchema,
  PongStartMessageSchema,
  PongResetMessageSchema,
  ChatSendMessageSchema,
  ChatQuickMessageSchema,
  ChatStickerMessageSchema,
  ChatReportMessageSchema,
  ChatBlockMessageSchema,
]);
