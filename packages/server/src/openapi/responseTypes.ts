/** Type-only links to the public DTO producers. Never describe database models here. */
import type { toAuthUserDto } from "../auth/userDto";
import type {
  toAccessCredentialsDto,
  toAuthFeaturesDto,
  toDeviceApprovalDto,
  toLoginVerificationDto,
  toEmailVerificationDto,
  toSessionCredentialsDto,
} from "../routes/authRoutes";
import type { toTrustedDeviceDto } from "../services/accountSecurityService";
import type { RankTier } from "../rating/rankTiers";
import type { toOwnProfileDto, toPublicProfileDto } from "../profile/dto";
import type { MatchService } from "../services/matchService";
import type { MatchHistoryService } from "../services/matchHistoryService";
import type { MatchActionService } from "../services/matchActionService";
import type { PlayerStatisticsService } from "../services/playerStatisticsService";
import type { RatingService } from "../services/ratingService";
import type { LeaderboardService } from "../services/leaderboardService";
import type { ReplayQueryService } from "../services/replayQueryService";
import type { AdminService } from "../services/adminService";
import type { AuditLogReader } from "../services/auditLogService";
import type { MatchmakingService } from "../services/matchmakingService";
import type { toBotMatchDto } from "../routes/botRoutes";
import type { listRoomSummaries } from "../store";
import type { readLeaderboardConfig } from "../leaderboard/config";
import type { getTestRoomCapabilities } from "../testRoom/access";
import type { HeroMeta } from "rules";
import type { toCreatedRoomDto, toCreatedGameDto, serverInfo } from "../routes";
import type { healthStatus } from "../routes/healthRoutes";
import type { FriendService } from "../services/friendService";
import type { NotificationService } from "../services/notificationService";
import type { DirectMessageService } from "../services/directMessageService";
import type { InviteService } from "../invites/inviteService";
import type { ChatModerationService } from "../services/chatModerationService";
import type { EssenceService } from "../services/essenceService";
import type { CosmeticInventoryService } from "../services/cosmeticInventoryService";
import type { ShopService } from "../services/shopService";
import type { RewardService } from "../services/rewardService";

export type CurrentUser = { user: ReturnType<typeof toAuthUserDto> };
export type AuthCredentials = ReturnType<typeof toAccessCredentialsDto>;
export type AuthSessionCredentials = ReturnType<typeof toSessionCredentialsDto>;
export type LoginVerificationRequired = ReturnType<typeof toLoginVerificationDto>;
export type EmailVerificationRequired = ReturnType<typeof toEmailVerificationDto>;
export type LoginResult =
  | AuthSessionCredentials
  | LoginVerificationRequired
  | EmailVerificationRequired;
export type RegisterResult = AuthSessionCredentials | EmailVerificationRequired;
export type DeviceApproval = AuthSessionCredentials | ReturnType<typeof toDeviceApprovalDto>;
export type AuthFeatures = ReturnType<typeof toAuthFeaturesDto>;
export type TrustedDevices = { devices: ReturnType<typeof toTrustedDeviceDto>[] };
export type RatingRankTier = RankTier;
export type OwnProfile = { profile: ReturnType<typeof toOwnProfileDto> };
export type PublicProfile = { profile: ReturnType<typeof toPublicProfileDto> };
export type EssenceWallet = { essence: Awaited<ReturnType<EssenceService["getWallet"]>> };
export type CosmeticInventory = {
  inventory: Awaited<ReturnType<CosmeticInventoryService["listOwned"]>>;
};
export type ShopOffer = { shop: ReturnType<ShopService["offer"]> };
export type Achievements = {
  achievements: Awaited<ReturnType<RewardService["achievements"]>>;
};
export type AchievementClaim = {
  claim: Awaited<ReturnType<RewardService["claimAchievement"]>>;
};
export type SecretDiscovery = {
  secret: Awaited<ReturnType<RewardService["discoverSecret"]>>;
};
export type DailyTasks = { daily: Awaited<ReturnType<RewardService["daily"]>> };
export type EssenceCatalog = {
  catalog: ReturnType<typeof import("../payments/catalog").essenceCatalog>;
};
export type EssencePacks = {
  payments: Awaited<ReturnType<import("../services/paymentService").PaymentService["packs"]>>;
};
export type EssenceCheckout = {
  checkout: Awaited<ReturnType<import("../services/paymentService").PaymentService["startCheckout"]>>;
};
export type EssenceOrder = {
  order: ReturnType<typeof import("../services/paymentService").toPaymentOrderDto>;
};
export type PaymentWebhookReceipt = {
  webhook: { outcome: import("../services/paymentService").WebhookOutcome };
};
export type ShopPurchase = { purchase: Awaited<ReturnType<ShopService["purchase"]>> };
export type MatchDetails = Awaited<ReturnType<MatchService["getFinishedMatchDetails"]>>;
export type MatchHistory = Awaited<ReturnType<MatchHistoryService["getUserMatchHistory"]>>;
export type MatchActions = Awaited<
  ReturnType<MatchActionService["getCompletedMatchActionHistory"]>
>;
export type PlayerStatistics = Awaited<ReturnType<PlayerStatisticsService["getPlayerStatistics"]>>;
export type PlayerModeRating = Awaited<ReturnType<RatingService["getPlayerRating"]>>;
export type PlayerRatings = Awaited<ReturnType<RatingService["getAllPlayerRatings"]>>;
export type RatingHistory = Awaited<ReturnType<RatingService["getRatingHistory"]>>;
export type Leaderboard = Awaited<ReturnType<LeaderboardService["getLeaderboard"]>>;
export type ReplayMetadata = Awaited<ReturnType<ReplayQueryService["getMetadata"]>>;
export type ReplayState = Awaited<ReturnType<ReplayQueryService["getState"]>>;
export type ReplayEvents = Awaited<ReturnType<ReplayQueryService["getEvents"]>>;
export type AdminUsers = Awaited<ReturnType<AdminService["listUsers"]>>;
export type AdminUser = Awaited<ReturnType<AdminService["getUser"]>>;
export type AdminUserMutation = Awaited<ReturnType<AdminService["setBlocked"]>>;
export type AdminMatches = Awaited<ReturnType<AdminService["listMatches"]>>;
export type AdminMatch = Awaited<ReturnType<AdminService["getMatch"]>>;
export type AdminMatchActions = Awaited<ReturnType<AdminService["listActions"]>>;
export type AdminSummary = Awaited<ReturnType<AdminService["summary"]>>;
export type AuditEvents = Awaited<ReturnType<AuditLogReader["list"]>>;
export type AdminChatReports = Awaited<ReturnType<ChatModerationService["list"]>>;
export type AdminChatReport = Awaited<ReturnType<ChatModerationService["get"]>>;
export type AdminChatReportResolution = Awaited<ReturnType<ChatModerationService["resolve"]>>;
export type AdminChatMute = Awaited<ReturnType<ChatModerationService["mute"]>>;
export type MatchmakingStatus = ReturnType<MatchmakingService["getSnapshot"]>;
export type BotMatch = ReturnType<typeof toBotMatchDto>;
export type Rooms = ReturnType<typeof listRoomSummaries>;
export type Room = Rooms[number];
export type CreatedRoom = ReturnType<typeof toCreatedRoomDto>;
export type CreatedGame = ReturnType<typeof toCreatedGameDto>;
export type CompetitiveConfig = ReturnType<typeof readLeaderboardConfig>;
export type Capabilities = { testRooms: ReturnType<typeof getTestRoomCapabilities> };
export type Hero = HeroMeta;
export type Heroes = HeroMeta[];
export type ServerInfo = ReturnType<typeof serverInfo>;
export type Health = ReturnType<typeof healthStatus>;
export type Friends = Awaited<ReturnType<FriendService["listFriends"]>>;
export type FriendRequests = Awaited<ReturnType<FriendService["listRequests"]>>;
export type FriendRequestCount = Awaited<ReturnType<FriendService["incomingCount"]>>;
export type Friend = Awaited<ReturnType<FriendService["accept"]>>;
export type Relationship = Awaited<ReturnType<FriendService["relationshipWith"]>>;
export type BlockedPlayers = Awaited<ReturnType<FriendService["listBlocks"]>>;
export type PlayerSearch = Awaited<ReturnType<FriendService["search"]>>;
export type Presence = Awaited<ReturnType<FriendService["presenceOf"]>>;
export type Notifications = Awaited<ReturnType<NotificationService["list"]>>;
export type NotificationsRead = Awaited<ReturnType<NotificationService["markAllRead"]>>;
export type Conversations = Awaited<ReturnType<DirectMessageService["conversations"]>>;
export type DirectMessages = Awaited<ReturnType<DirectMessageService["history"]>>;
export type DirectMessage = Awaited<ReturnType<DirectMessageService["send"]>>;
export type DirectMessageUnread = Awaited<ReturnType<DirectMessageService["unreadCount"]>>;
export type LobbyInvite = Awaited<ReturnType<InviteService["send"]>>;
export type LobbyInvites = ReturnType<InviteService["list"]>;

export interface ApiResponses {
  Friends: Friends;
  FriendRequests: FriendRequests;
  FriendRequestCount: FriendRequestCount;
  Friend: Friend;
  Relationship: Relationship;
  BlockedPlayers: BlockedPlayers;
  PlayerSearch: PlayerSearch;
  Presence: Presence;
  Notifications: Notifications;
  NotificationsRead: NotificationsRead;
  Conversations: Conversations;
  DirectMessages: DirectMessages;
  DirectMessage: DirectMessage;
  DirectMessageUnread: DirectMessageUnread;
  LobbyInvite: LobbyInvite;
  LobbyInvites: LobbyInvites;
  ActiveMatch: { match: import("../services/activeMatchService").ActiveMatch | null };
  CurrentUser: CurrentUser;
  AuthCredentials: AuthCredentials;
  AuthSessionCredentials: AuthSessionCredentials;
  LoginResult: LoginResult;
  RegisterResult: RegisterResult;
  EmailVerificationRequired: EmailVerificationRequired;
  DeviceApproval: DeviceApproval;
  AuthFeatures: AuthFeatures;
  TrustedDevices: TrustedDevices;
  RankTier: RatingRankTier;
  OwnProfile: OwnProfile;
  PublicProfile: PublicProfile;
  EssenceWallet: EssenceWallet;
  CosmeticInventory: CosmeticInventory;
  ShopOffer: ShopOffer;
  ShopPurchase: ShopPurchase;
  EssenceCatalog: EssenceCatalog;
  EssencePacks: EssencePacks;
  EssenceCheckout: EssenceCheckout;
  EssenceOrder: EssenceOrder;
  PaymentWebhookReceipt: PaymentWebhookReceipt;
  Achievements: Achievements;
  AchievementClaim: AchievementClaim;
  DailyTasks: DailyTasks;
  SecretDiscovery: SecretDiscovery;
  MatchDetails: MatchDetails;
  MatchHistory: MatchHistory;
  MatchActions: MatchActions;
  PlayerStatistics: PlayerStatistics;
  PlayerModeRating: PlayerModeRating;
  PlayerRatings: PlayerRatings;
  RatingHistory: RatingHistory;
  Leaderboard: Leaderboard;
  ReplayMetadata: ReplayMetadata;
  ReplayState: ReplayState;
  ReplayEvents: ReplayEvents;
  AdminUsers: AdminUsers;
  AdminUser: AdminUser;
  AdminUserMutation: AdminUserMutation;
  AdminMatches: AdminMatches;
  AdminMatch: AdminMatch;
  AdminMatchActions: AdminMatchActions;
  AdminSummary: AdminSummary;
  AdminChatReports: AdminChatReports;
  AdminChatReport: AdminChatReport;
  AdminChatReportResolution: AdminChatReportResolution;
  AdminChatMute: AdminChatMute;
  AuditEvents: AuditEvents;
  MatchmakingStatus: MatchmakingStatus;
  BotMatch: BotMatch;
  Rooms: Rooms;
  Room: Room;
  CreatedRoom: CreatedRoom;
  CreatedGame: CreatedGame;
  CompetitiveConfig: CompetitiveConfig;
  Capabilities: Capabilities;
  Hero: Hero;
  Heroes: Heroes;
  ServerInfo: ServerInfo;
  Health: Health;
}
