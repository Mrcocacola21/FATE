import { API_BASE } from "./config";
import { ApiError, createApiClient, isRecord, type ApiClient } from "./client";
import { authClient } from "../auth/authStore";
import type { OwnProfile, ProfileApi, PublicProfile } from "../profile/types";
import { isLanguage } from "../i18n/registry";
import { isFigureFrameId } from "../../../rules/src/cosmetics/figureFrames";
import { isSealId } from "../../../rules/src/cosmetics/seals";
import { isBackdropId, isDiceId, isTitleId } from "../../../rules/src/cosmetics/catalog";

function publicProfile(value: unknown): PublicProfile {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    typeof value.username !== "string" ||
    typeof value.createdAt !== "string" ||
    ![value.displayName, value.avatarUrl].every(
      (field) => field === null || typeof field === "string",
    )
  )
    throw new ApiError("INVALID_RESPONSE");
  return {
    id: value.id,
    username: value.username,
    createdAt: value.createdAt,
    displayName: value.displayName as string | null,
    avatarUrl: value.avatarUrl as string | null,
    // Older servers do not send these, and a retired one reads as none.
    backdrop: isBackdropId(value.backdrop) ? value.backdrop : null,
    title: isTitleId(value.title) ? value.title : null,
  };
}
export function parsePublicProfile(value: unknown): PublicProfile {
  if (!isRecord(value)) throw new ApiError("INVALID_RESPONSE");
  return publicProfile(value.profile);
}
export function parseOwnProfile(value: unknown): OwnProfile {
  if (!isRecord(value) || !isRecord(value.profile)) throw new ApiError("INVALID_RESPONSE");
  const profile = value.profile;
  if (
    typeof profile.email !== "string" ||
    typeof profile.updatedAt !== "string" ||
    !isLanguage(profile.preferredLanguage) ||
    (profile.preferredTheme !== "light" && profile.preferredTheme !== "dark")
  )
    throw new ApiError("INVALID_RESPONSE");
  return {
    ...publicProfile(profile),
    email: profile.email,
    updatedAt: profile.updatedAt,
    preferredLanguage: profile.preferredLanguage,
    preferredTheme: profile.preferredTheme,
    // Older servers do not send it; requests were open to everyone there.
    friendRequests: profile.friendRequests === "NOBODY" ? "NOBODY" : "EVERYONE",
    presenceVisibility:
      profile.presenceVisibility === "FRIENDS" || profile.presenceVisibility === "NOBODY"
        ? profile.presenceVisibility
        : "EVERYONE",
    lobbyInvites:
      profile.lobbyInvites === "FRIENDS" || profile.lobbyInvites === "NOBODY"
        ? profile.lobbyInvites
        : "EVERYONE",
    // Older servers do not send it; friends could always write there.
    directMessages: profile.directMessages === "NOBODY" ? "NOBODY" : "FRIENDS",
    // Older servers do not send it, and a retired frame reads as none.
    figureFrame: isFigureFrameId(profile.figureFrame) ? profile.figureFrame : null,
    // Older servers do not send it, and a retired seal reads as the default.
    seal: isSealId(profile.seal) ? profile.seal : null,
    dice: isDiceId(profile.dice) ? profile.dice : null,
  };
}
export function createProfileApi(client: ApiClient, authenticated: ApiClient): ProfileApi {
  return {
    getOwn: () => authenticated.request("/api/profile", parseOwnProfile),
    updateOwn: (patch) =>
      authenticated.request("/api/profile", parseOwnProfile, {
        method: "PATCH",
        body: JSON.stringify(patch),
      }),
    uploadAvatar: (image) =>
      authenticated.request("/api/profile/avatar", parseOwnProfile, {
        method: "PUT",
        headers: { "Content-Type": image.type },
        body: image,
      }),
    getPublic: (username) =>
      client.request(`/api/users/${encodeURIComponent(username)}`, parsePublicProfile),
  };
}
export const profileApi = createProfileApi(createApiClient(API_BASE), authClient);
