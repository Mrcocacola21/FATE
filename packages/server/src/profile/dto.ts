import type { ProfileWithOwner } from "../repositories/profileRepository";
import { isBackdropId, isDiceId, isFigureFrameId, isSealId, isTitleId } from "rules";
import { toPublicLanguage } from "./languages";

export function toPublicProfileDto(profile: ProfileWithOwner) {
  return {
    id: profile.userId,
    username: profile.username,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    /** The picture behind the profile; null shows none. */
    backdrop: isBackdropId(profile.backdrop) ? profile.backdrop : null,
    /** The title under the name; null shows none. */
    title: isTitleId(profile.title) ? profile.title : null,
    createdAt: profile.user.createdAt.toISOString(),
  };
}

export function toOwnProfileDto(profile: ProfileWithOwner) {
  return {
    ...toPublicProfileDto(profile),
    email: profile.user.email,
    preferredLanguage: toPublicLanguage(profile.preferredLanguage),
    preferredTheme: profile.preferredTheme,
    friendRequests: profile.friendRequests,
    presenceVisibility: profile.presenceVisibility,
    lobbyInvites: profile.lobbyInvites,
    directMessages: profile.directMessages,
    figureFrame: isFigureFrameId(profile.figureFrame) ? profile.figureFrame : null,
    seal: isSealId(profile.seal) ? profile.seal : null,
    dice: isDiceId(profile.dice) ? profile.dice : null,
    updatedAt: profile.updatedAt.toISOString(),
  };
}
