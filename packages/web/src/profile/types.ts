import type { FigureFrameId } from "../../../rules/src/cosmetics/figureFrames";
import type { SealId } from "../../../rules/src/cosmetics/seals";
import type { BackdropId, DiceId, TitleId } from "../../../rules/src/cosmetics/catalog";
import type { Language } from "../i18n";
import type { Theme } from "../theme";

export interface PublicProfile {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  /** The picture behind the profile and mini-profile; null shows none. */
  backdrop?: BackdropId | null;
  /** The title under the name; null shows none. */
  title?: TitleId | null;
  createdAt: string;
}
export interface OwnProfile extends PublicProfile {
  email: string;
  preferredLanguage: Language;
  preferredTheme: Theme;
  /** Who may send this player friend requests. */
  friendRequests: "EVERYONE" | "NOBODY";
  /** Who sees this player's online status; friends also see the lobby or battle. */
  presenceVisibility: "EVERYONE" | "FRIENDS" | "NOBODY";
  /** Who may invite this player into a lobby. */
  lobbyInvites: "EVERYONE" | "FRIENDS" | "NOBODY";
  /** Who may send this player private messages; friendship is always needed too. */
  directMessages: "FRIENDS" | "NOBODY";
  /** The frame this player's figures wear in battle; null wears none. */
  figureFrame: FigureFrameId | null;
  /** The wax seal this player stamps to accept a rated match; null stamps the default. */
  seal: SealId | null;
  /** The dice this player rolls with; null rolls the default. */
  dice?: DiceId | null;
  updatedAt: string;
}
export type ProfilePatch = Partial<
  Pick<
    OwnProfile,
    | "username"
    | "displayName"
    | "avatarUrl"
    | "preferredLanguage"
    | "preferredTheme"
    | "friendRequests"
    | "presenceVisibility"
    | "lobbyInvites"
    | "directMessages"
    | "figureFrame"
    | "seal"
    | "dice"
    | "backdrop"
    | "title"
  >
>;
export interface ProfileApi {
  getOwn(): Promise<OwnProfile>;
  updateOwn(patch: ProfilePatch): Promise<OwnProfile>;
  /** Raw PNG, JPEG or WebP; the server stores it and points avatarUrl at it. */
  uploadAvatar(image: Blob): Promise<OwnProfile>;
  getPublic(username: string): Promise<PublicProfile>;
}
