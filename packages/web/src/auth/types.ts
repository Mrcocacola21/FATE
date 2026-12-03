import type { Language } from "../i18n/registry";
import type { Theme } from "../theme";

export interface AuthUser {
  id: string;
  role: "USER" | "MODERATOR" | "ADMIN";
  email: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  createdAt: string;
}

export interface LoginInput {
  email: string;
  password: string;
}
export interface RegisterInput extends LoginInput {
  username: string;
  /** The guest's current UI choice; otherwise the new profile starts as en/light. */
  preferredLanguage?: Language;
  preferredTheme?: Theme;
}
export interface AccessCredentials {
  accessToken: string;
  accessTokenExpiresIn: number;
}
export interface AccountCredentials extends AccessCredentials {
  user: AuthUser;
}

/** A correct password from a browser the account has not trusted yet: a code was emailed. */
export interface LoginVerification {
  challengeId: string;
  /** Masked, e.g. pl****@example.com. */
  email: string;
  expiresIn: number;
}
export type LoginResult =
  | AccountCredentials
  | { verification: LoginVerification }
  | { emailVerification: LoginVerification };

/** A code step on the cover: a new browser, or an account whose email is not confirmed yet. */
export interface PendingVerification extends LoginVerification {
  purpose: "device" | "email";
}

export interface AuthApi {
  login(input: LoginInput): Promise<LoginResult>;
  register(input: RegisterInput): Promise<LoginResult>;
  refresh(): Promise<AccessCredentials>;
  logout(): Promise<void>;
  getMe(token: string): Promise<AuthUser>;
}
