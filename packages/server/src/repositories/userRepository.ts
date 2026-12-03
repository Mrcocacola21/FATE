import { GAME_MODE_IDS } from "rules";
import type { Prisma, PrismaClient, ProfileTheme, User } from "@prisma/client";
import { getDatabaseClient } from "../db/client";
import { toStoredLanguage, type PublicProfileLanguage } from "../profile/languages";
import { INITIAL_RATING } from "../rating/constants";

export interface CreateUserInput {
  email: string;
  passwordHash?: string | null;
  profile?: {
    username: string;
    displayName?: string | null;
    avatarUrl?: string | null;
  };
}

export type UserWithProfile = Prisma.UserGetPayload<{ include: { profile: true } }>;

export interface CreateAccountInput {
  id: string;
  email: string;
  username: string;
  passwordHash: string;
  preferredLanguage?: PublicProfileLanguage;
  preferredTheme?: ProfileTheme;
  /** Null while the address still has to be confirmed with an emailed code. */
  emailVerifiedAt: Date | null;
  /** Absent for an unverified account: it gets a session only after the code. */
  session?: { id: string; refreshTokenHash: string; expiresAt: Date };
}

export class UserRepository {
  constructor(private readonly database: PrismaClient = getDatabaseClient()) {}

  findById(id: string): Promise<User | null> {
    return this.database.user.findUnique({ where: { id } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.database.user.findUnique({ where: { email } });
  }

  findAccountById(id: string): Promise<UserWithProfile | null> {
    return this.database.user.findUnique({ where: { id }, include: { profile: true } });
  }

  findAccountByEmail(email: string): Promise<UserWithProfile | null> {
    return this.database.user.findUnique({ where: { email }, include: { profile: true } });
  }

  /** Which of a sign-up's identifiers already belong to an account (exact match, as stored). */
  async findTakenIdentity(email: string, username: string) {
    const [byEmail, byUsername] = await Promise.all([
      this.database.user.findUnique({ where: { email }, select: { id: true } }),
      this.database.profile.findUnique({ where: { username }, select: { userId: true } }),
    ]);
    return { email: byEmail !== null, username: byUsername !== null };
  }

  createAccount(input: CreateAccountInput): Promise<UserWithProfile> {
    // Prisma nested writes run in one transaction, including the initial session.
    return this.database.user.create({
      data: {
        id: input.id,
        email: input.email,
        passwordHash: input.passwordHash,
        emailVerifiedAt: input.emailVerifiedAt,
        profile: {
          create: {
            username: input.username,
            ...(input.preferredLanguage
              ? { preferredLanguage: toStoredLanguage(input.preferredLanguage) }
              : {}),
            ...(input.preferredTheme ? { preferredTheme: input.preferredTheme } : {}),
          },
        },
        ratings: { create: GAME_MODE_IDS.map((gameMode) => ({ gameMode, ...INITIAL_RATING })) },
        ...(input.session ? { authSessions: { create: input.session } } : {}),
      },
      include: { profile: true },
    });
  }

  create(input: CreateUserInput): Promise<User> {
    return this.database.user.create({
      data: {
        email: input.email,
        passwordHash: input.passwordHash,
        // Seeded and administrative accounts do not go through the emailed code.
        emailVerifiedAt: new Date(),
        profile: input.profile ? { create: input.profile } : undefined,
      },
    });
  }
}
