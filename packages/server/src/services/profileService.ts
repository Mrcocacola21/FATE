import { parseInput } from "../validation/parseRequest";
import { Prisma } from "@prisma/client";
import { AuthError } from "../auth/authErrors";
import { toOwnProfileDto, toPublicProfileDto } from "../profile/dto";
import { profilePatchSchema, type ProfilePatch } from "../profile/schemas";
import { parseAvatarImage } from "../profile/avatarImage";
import { AppError } from "../errors/appError";
import type { ProfileRepository } from "../repositories/profileRepository";
import type { CosmeticOwnership, CosmeticRef } from "./cosmeticInventoryService";

/** The profile fields that equip a cosmetic, and the catalog kind each one names. */
const EQUIPPED_COSMETICS = [
  ["figureFrame", "frame"],
  ["seal", "seal"],
  ["dice", "dice"],
  ["backdrop", "backdrop"],
  ["title", "title"],
] as const;

/** The cosmetics a patch equips; null (the default or none) is always allowed. */
export function equippedCosmetics(patch: ProfilePatch): CosmeticRef[] {
  return EQUIPPED_COSMETICS.flatMap(([field, kind]) => {
    const id = patch[field];
    return typeof id === "string" ? [{ kind, id }] : [];
  });
}

export class ProfileService {
  constructor(
    private readonly profiles: ProfileRepository,
    private readonly cosmetics: CosmeticOwnership,
  ) {}

  async getOwnProfile(userId: string) {
    const profile = await this.profiles.findByUserId(userId);
    // Legacy identities without a Profile must be repaired explicitly by their importer/fixture.
    if (!profile) throw new AuthError("USER_NOT_FOUND");
    return toOwnProfileDto(profile);
  }

  async getPublicProfile(username: string) {
    const profile = await this.profiles.findByUsername(username);
    if (!profile) throw new AuthError("USER_NOT_FOUND");
    return toPublicProfileDto(profile);
  }

  async uploadAvatar(userId: string, contentType: string | undefined, body: unknown) {
    const image = parseAvatarImage(contentType, body);
    try {
      return toOwnProfileDto(await this.profiles.saveAvatar(userId, image));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025")
        throw new AuthError("USER_NOT_FOUND");
      throw error;
    }
  }

  async getAvatar(userId: string) {
    const avatar = await this.profiles.findAvatar(userId);
    if (!avatar) throw new AppError("AVATAR_NOT_FOUND", 404, "Avatar not found.");
    return avatar;
  }

  async updateOwnProfile(userId: string, input: ProfilePatch) {
    const parsed = parseInput(profilePatchSchema, input);
    if (Object.keys(parsed).length === 0) return this.getOwnProfile(userId);
    // Only owned items may be equipped: free ones, or ones earned, bought or grandfathered.
    await this.cosmetics.assertOwned(userId, equippedCosmetics(parsed));
    try {
      return toOwnProfileDto(await this.profiles.updateByUserId(userId, parsed));
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        // The unique constraint arbitrates simultaneous claims, including races after any read.
        const target = error.meta?.target;
        const fields = Array.isArray(target) ? target : [target];
        if (error.code === "P2002" && fields.includes("username") && parsed.username !== undefined)
          throw new AuthError("USERNAME_ALREADY_TAKEN");
        if (error.code === "P2025") throw new AuthError("USER_NOT_FOUND");
      }
      throw error;
    }
  }
}
