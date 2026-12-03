import { z } from "zod";
import { profileLanguages } from "../profile/languages";

const email = z.string().trim().toLowerCase().max(320).email();
const password = z.string().min(8).max(128);

// Registration and profile editing share case-sensitive handle semantics.
export const usernameSchema = z
  .string()
  .trim()
  .min(3)
  .max(32)
  .regex(/^[A-Za-z0-9_-]+$/);

export const registerSchema = z
  .object({
    email,
    username: usernameSchema,
    password,
    // Carries the guest's current UI choice into the new profile instead of en/light defaults.
    preferredLanguage: z.enum(profileLanguages).optional(),
    preferredTheme: z.enum(["light", "dark"]).optional(),
  })
  .strict();

export const loginSchema = z.object({ email, password }).strict();

export const loginCodeSchema = z
  .object({
    challengeId: z.string().uuid(),
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/),
  })
  .strict();

export const emailCodeSchema = loginCodeSchema;
export const emailResendSchema = z.object({ challengeId: z.string().uuid() }).strict();

const linkToken = z.string().min(1).max(128);
export const loginLinkSchema = z.object({ token: linkToken }).strict();
export const forgotPasswordSchema = z.object({ email }).strict();
export const resetPasswordSchema = z.object({ token: linkToken, password }).strict();
