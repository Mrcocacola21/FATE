import { emptyObjectSchema, idParamsSchema } from "../validation/commonSchemas";
import { correlateUser } from "../observability/requestContext";
import { documented, protectedErrors } from "../openapi/contract";
import { parseInput } from "../validation/parseRequest";
import type { MatchmakingService } from "../services/matchmakingService";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { AuthError } from "../auth/authErrors";
import { readAuthConfig } from "../auth/config";
import { accessTokenPreHandler } from "../auth/authMiddleware";
import {
  REFRESH_COOKIE,
  refreshCookieOptions,
  requireTrustedAuthOrigin,
} from "../auth/httpSecurity";
import {
  emailCodeSchema,
  emailResendSchema,
  forgotPasswordSchema,
  loginCodeSchema,
  loginLinkSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
} from "../auth/schemas";
import {
  DEVICE_COOKIE,
  deviceCookieOptions,
  readAccountEmailConfig,
  userAgentOf,
} from "../auth/accountEmail";
import { createMailer, readMailConfig, type Mailer } from "../mail/mailer";
import { checkEmailDomain } from "../auth/emailDomain";
import { safeError } from "../observability/logger";
import { TokenService } from "../auth/tokens";
import type { toAuthUserDto } from "../auth/userDto";
import { registerApiErrorHandler } from "./apiErrorHandler";
import {
  UserRepository,
  AuthSessionRepository,
  DeviceRepository,
  AccountRecoveryRepository,
} from "../repositories";
import { AuthService } from "../services/authService";
import {
  AccountSecurityService,
  type DeviceContext,
  type LoginVerification,
} from "../services/accountSecurityService";

type Credentials = {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
};

export function toAccessCredentialsDto(
  credentials: Pick<Credentials, "accessToken" | "accessTokenExpiresIn">,
) {
  return {
    accessToken: credentials.accessToken,
    accessTokenExpiresIn: credentials.accessTokenExpiresIn,
  };
}

export function toSessionCredentialsDto(
  credentials: Pick<Credentials, "accessToken" | "accessTokenExpiresIn">,
  user: ReturnType<typeof toAuthUserDto>,
) {
  return { user, ...toAccessCredentialsDto(credentials) };
}

export function toLoginVerificationDto(verification: LoginVerification) {
  return {
    verification: {
      challengeId: verification.challengeId,
      email: verification.email,
      expiresIn: verification.expiresIn,
    },
  };
}

export function toEmailVerificationDto(verification: LoginVerification) {
  return {
    emailVerification: {
      challengeId: verification.challengeId,
      email: verification.email,
      expiresIn: verification.expiresIn,
    },
  };
}

export function toDeviceApprovalDto() {
  return { approved: true as const };
}

export function toAuthFeaturesDto(emailFlows: boolean) {
  return { emailFlows };
}

function deviceContext(request: FastifyRequest): DeviceContext {
  return {
    token: request.cookies[DEVICE_COOKIE],
    userAgent: userAgentOf(request.headers["user-agent"]),
  };
}

/** Checked before any repository is built, so a database-less deploy answers 404 too. */
function requireEmailFlows() {
  if (!readAccountEmailConfig().enabled) throw new AuthError("EMAIL_FLOWS_DISABLED");
}

function setDeviceCookie(reply: FastifyReply, token: string | undefined) {
  if (token) reply.setCookie(DEVICE_COOKIE, token, deviceCookieOptions());
}

function sendCredentials(
  reply: FastifyReply,
  credentials: Credentials,
  user?: ReturnType<typeof toAuthUserDto>,
) {
  reply.setCookie(REFRESH_COOKIE, credentials.refreshToken, {
    ...refreshCookieOptions(),
    expires: credentials.refreshExpiresAt,
  });
  return reply.send(
    user === undefined
      ? toAccessCredentialsDto(credentials)
      : toSessionCredentialsDto(credentials, user),
  );
}

export async function authRoutes(
  server: FastifyInstance,
  options: { matchmaking?: MatchmakingService } = {},
): Promise<void> {
  await server.register(cookie);
  await server.register(rateLimit, {
    global: false,
    errorResponseBuilder: () => new AuthError("RATE_LIMITED"),
  });
  server.decorateRequest("authUserId", null);

  // Auth configuration and PostgreSQL are requested lazily, keeping gameplay independent.
  let tokens: TokenService | undefined;
  let service: AuthService | undefined;
  let security: AccountSecurityService | undefined;
  let mailer: Mailer | undefined;
  const getTokens = () => (tokens ??= new TokenService(readAuthConfig()));
  const getMailer = () =>
    (mailer ??= createMailer(readMailConfig(), (text) => server.log.info(text)));
  const getSecurity = () =>
    (security ??= new AccountSecurityService({
      tokens: getTokens(),
      users: new UserRepository(),
      sessions: new AuthSessionRepository(),
      devices: new DeviceRepository(),
      recovery: new AccountRecoveryRepository(),
      config: () => readAccountEmailConfig(),
      mailer: getMailer,
      webOrigin: () => process.env.WEB_ORIGIN ?? "http://localhost:5173",
      onBackgroundError: (error) =>
        server.log.error({ err: safeError(error) }, "Account email could not be sent"),
    }));
  const getService = () =>
    (service ??= new AuthService(
      getTokens(),
      new UserRepository(),
      new AuthSessionRepository(),
      getSecurity(),
      // Tests register throwaway domains offline; the DNS check is covered by its own unit tests.
      process.env.NODE_ENV === "test"
        ? {}
        : { checkEmailDomain: (email) => checkEmailDomain(email) },
    ));

  server.addHook("onRequest", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
  });

  registerApiErrorHandler(server, (failure, reply) => {
    if (failure.code === "INVALID_REFRESH_TOKEN")
      reply.clearCookie(REFRESH_COOKIE, refreshCookieOptions());
  });

  server.post(
    "/register",
    {
      bodyLimit: 4096,
      onRequest: requireTrustedAuthOrigin,
      ...documented(
        {
          operationId: "registerUser",
          tag: "Auth",
          summary: "Register an account and issue credentials, or ask for the emailed code",
          description:
            "With account email enabled the account is created unverified and the answer is { emailVerification } instead of credentials: a six-digit code was emailed and /register/verify finishes the sign-up. Each refusal names its field: EMAIL_ALREADY_REGISTERED, EMAIL_UNDELIVERABLE (the domain has no mail or address records; lookups that fail or time out let the sign-up through), USERNAME_ALREADY_TAKEN, PASSWORD_TOO_COMMON, PASSWORD_MATCHES_IDENTITY, PASSWORD_TOO_SIMPLE.",
          body: registerSchema,
          response: "RegisterResult",
          success: 201,
          cookie: "set",
          errors: {
            400: [
              "VALIDATION_ERROR",
              "EMAIL_UNDELIVERABLE",
              "PASSWORD_TOO_COMMON",
              "PASSWORD_MATCHES_IDENTITY",
              "PASSWORD_TOO_SIMPLE",
            ],
            403: ["FORBIDDEN_ORIGIN"],
            409: ["EMAIL_ALREADY_REGISTERED", "USERNAME_ALREADY_TAKEN"],
            429: ["RATE_LIMITED"],
            503: ["DATABASE_UNAVAILABLE", "AUTH_UNAVAILABLE"],
          },
          requestExample: {
            username: "player_one",
            email: "player@example.com",
            password: "example-password",
          },
        },
        { rateLimit: { max: 5, timeWindow: "1 minute" } },
      ),
    },
    async (request, reply) => {
      const input = parseInput(registerSchema, request.body);
      refreshCookieOptions();
      const result = await getService().register(input, deviceContext(request));
      setDeviceCookie(reply, result.deviceToken);
      if (result.kind === "emailVerification")
        return reply.code(201).send(toEmailVerificationDto(result.verification));
      correlateUser(request, result.user.id);
      return sendCredentials(reply.code(201), result, result.user);
    },
  );

  server.post(
    "/register/verify",
    {
      bodyLimit: 4096,
      onRequest: requireTrustedAuthOrigin,
      ...documented(
        {
          operationId: "verifyEmailCode",
          tag: "Auth",
          summary: "Confirm the account's email with the emailed code and issue credentials",
          description:
            "Codes are single-use, expire in 15 minutes and allow five attempts. The browser that enters the code becomes trusted.",
          body: emailCodeSchema,
          response: "AuthSessionCredentials",
          cookie: "set",
          errors: {
            400: ["VALIDATION_ERROR", "INVALID_VERIFICATION_CODE", "VERIFICATION_EXPIRED"],
            403: ["FORBIDDEN_ORIGIN", "ACCOUNT_BLOCKED"],
            404: ["EMAIL_FLOWS_DISABLED"],
            429: ["RATE_LIMITED"],
            503: ["DATABASE_UNAVAILABLE", "AUTH_UNAVAILABLE"],
          },
          requestExample: { challengeId: "8a1f9c62-3f0b-4f3f-9f3a-2f7d1c0b9e11", code: "042917" },
        },
        { rateLimit: { max: 10, timeWindow: "1 minute" } },
      ),
    },
    async (request, reply) => {
      const input = parseInput(emailCodeSchema, request.body);
      requireEmailFlows();
      refreshCookieOptions();
      const result = await getService().completeEmailVerification(
        input.challengeId,
        input.code,
        deviceContext(request),
      );
      correlateUser(request, result.user.id);
      setDeviceCookie(reply, result.deviceToken);
      return sendCredentials(reply, result, result.user);
    },
  );

  server.post(
    "/register/resend",
    {
      bodyLimit: 1024,
      onRequest: requireTrustedAuthOrigin,
      ...documented(
        {
          operationId: "resendEmailCode",
          tag: "Auth",
          summary: "Email a new sign-up code",
          description:
            "At most one new code a minute and five in 15 minutes per account; the previous code stays valid until it expires or a newer one is used.",
          body: emailResendSchema,
          response: "EmailVerificationRequired",
          errors: {
            400: ["VALIDATION_ERROR", "VERIFICATION_EXPIRED"],
            403: ["FORBIDDEN_ORIGIN"],
            404: ["EMAIL_FLOWS_DISABLED"],
            429: ["RATE_LIMITED"],
            503: ["DATABASE_UNAVAILABLE", "AUTH_UNAVAILABLE", "MAIL_UNAVAILABLE"],
          },
        },
        { rateLimit: { max: 5, timeWindow: "15 minutes" } },
      ),
    },
    async (request, reply) => {
      const input = parseInput(emailResendSchema, request.body);
      requireEmailFlows();
      const verification = await getSecurity().resendEmailVerification(input.challengeId);
      return reply.send(toEmailVerificationDto(verification));
    },
  );

  server.post(
    "/login",
    {
      bodyLimit: 4096,
      onRequest: requireTrustedAuthOrigin,
      ...documented(
        {
          operationId: "login",
          tag: "Auth",
          summary: "Log in and issue credentials, or ask for an emailed code",
          description:
            "With account email enabled, a correct password from a browser not yet trusted for the account returns { verification } instead of credentials and emails a six-digit code and a link. An account whose email was never confirmed returns { emailVerification } and gets a sign-up code instead. The HttpOnly fate_device cookie identifies the browser.",
          body: loginSchema,
          response: "LoginResult",
          cookie: "set",
          errors: {
            401: ["INVALID_CREDENTIALS"],
            403: ["FORBIDDEN_ORIGIN", "ACCOUNT_BLOCKED"],
            429: ["RATE_LIMITED"],
            503: ["DATABASE_UNAVAILABLE", "AUTH_UNAVAILABLE", "MAIL_UNAVAILABLE"],
          },
          requestExample: { email: "player@example.com", password: "example-password" },
        },
        { rateLimit: { max: 10, timeWindow: "1 minute" } },
      ),
    },
    async (request, reply) => {
      const input = parseInput(loginSchema, request.body);
      refreshCookieOptions();
      const result = await getService().login(input, deviceContext(request));
      setDeviceCookie(reply, result.deviceToken);
      if (result.kind === "verification")
        return reply.send(toLoginVerificationDto(result.verification));
      if (result.kind === "emailVerification")
        return reply.send(toEmailVerificationDto(result.verification));
      correlateUser(request, result.user.id);
      return sendCredentials(reply, result, result.user);
    },
  );

  const verificationErrors = {
    400: ["VALIDATION_ERROR", "INVALID_VERIFICATION_CODE", "VERIFICATION_EXPIRED"],
    403: ["FORBIDDEN_ORIGIN", "ACCOUNT_BLOCKED"],
    404: ["EMAIL_FLOWS_DISABLED"],
    429: ["RATE_LIMITED"],
    503: ["DATABASE_UNAVAILABLE", "AUTH_UNAVAILABLE"],
  };

  server.post(
    "/login/verify",
    {
      bodyLimit: 4096,
      onRequest: requireTrustedAuthOrigin,
      ...documented(
        {
          operationId: "verifyLoginCode",
          tag: "Auth",
          summary: "Confirm a new browser with the emailed code and issue credentials",
          description:
            "Only the browser that started the sign-in (same fate_device cookie) can use its code. Codes are single-use, expire in 15 minutes and allow five attempts.",
          body: loginCodeSchema,
          response: "AuthSessionCredentials",
          cookie: "set",
          errors: verificationErrors,
          requestExample: { challengeId: "8a1f9c62-3f0b-4f3f-9f3a-2f7d1c0b9e11", code: "042917" },
        },
        { rateLimit: { max: 10, timeWindow: "1 minute" } },
      ),
    },
    async (request, reply) => {
      const input = parseInput(loginCodeSchema, request.body);
      requireEmailFlows();
      refreshCookieOptions();
      const device = deviceContext(request);
      const verified = await getSecurity().verifyLoginCode(
        input.challengeId,
        input.code,
        device.token,
      );
      const result = await getService().issueSessionFor(verified.userId, verified.deviceId);
      correlateUser(request, result.user.id);
      return sendCredentials(reply, result, result.user);
    },
  );

  server.post(
    "/login/verify-link",
    {
      bodyLimit: 4096,
      onRequest: requireTrustedAuthOrigin,
      ...documented(
        {
          operationId: "verifyLoginLink",
          tag: "Auth",
          summary: "Confirm a new browser from the emailed link",
          description:
            "Trusts the browser that asked to sign in. Opened in that same browser it also issues credentials; anywhere else it returns { approved: true } and the original browser signs in again.",
          body: loginLinkSchema,
          response: "DeviceApproval",
          cookie: "set",
          errors: verificationErrors,
        },
        { rateLimit: { max: 10, timeWindow: "1 minute" } },
      ),
    },
    async (request, reply) => {
      const input = parseInput(loginLinkSchema, request.body);
      requireEmailFlows();
      refreshCookieOptions();
      const device = deviceContext(request);
      const verified = await getSecurity().verifyLoginLink(input.token, device.token);
      if (!verified.sameDevice) return reply.send(toDeviceApprovalDto());
      const result = await getService().issueSessionFor(verified.userId, verified.deviceId);
      correlateUser(request, result.user.id);
      return sendCredentials(reply, result, result.user);
    },
  );

  server.get(
    "/features",
    documented({
      operationId: "getAuthFeatures",
      tag: "Auth",
      summary: "Which account email flows this server offers",
      response: "AuthFeatures",
      errors: {},
    }),
    async () => toAuthFeaturesDto(readAccountEmailConfig().enabled),
  );

  server.post(
    "/password/forgot",
    {
      bodyLimit: 4096,
      onRequest: requireTrustedAuthOrigin,
      ...documented(
        {
          operationId: "requestPasswordReset",
          tag: "Auth",
          summary: "Email a password reset link",
          description:
            "Always 204, whether or not the address has an account. At most three links per account are sent in 15 minutes; links work once and expire in 30 minutes.",
          body: forgotPasswordSchema,
          success: 204,
          errors: {
            403: ["FORBIDDEN_ORIGIN"],
            404: ["EMAIL_FLOWS_DISABLED"],
            429: ["RATE_LIMITED"],
            503: ["DATABASE_UNAVAILABLE", "AUTH_UNAVAILABLE"],
          },
          requestExample: { email: "player@example.com" },
        },
        { rateLimit: { max: 5, timeWindow: "15 minutes" } },
      ),
    },
    async (request, reply) => {
      const input = parseInput(forgotPasswordSchema, request.body);
      requireEmailFlows();
      await getSecurity().requestPasswordReset(input.email);
      return reply.code(204).send();
    },
  );

  server.post(
    "/password/reset",
    {
      bodyLimit: 4096,
      onRequest: requireTrustedAuthOrigin,
      ...documented(
        {
          operationId: "resetPassword",
          tag: "Auth",
          summary: "Set a new password from an emailed link",
          description:
            "Consumes the link, sets the password and revokes every refresh session of the account. The browser that opened the link becomes trusted.",
          body: resetPasswordSchema,
          success: 204,
          cookie: "clear",
          errors: {
            400: ["VALIDATION_ERROR", "INVALID_RESET_TOKEN"],
            403: ["FORBIDDEN_ORIGIN"],
            404: ["EMAIL_FLOWS_DISABLED"],
            429: ["RATE_LIMITED"],
            503: ["DATABASE_UNAVAILABLE", "AUTH_UNAVAILABLE"],
          },
        },
        { rateLimit: { max: 10, timeWindow: "15 minutes" } },
      ),
    },
    async (request, reply) => {
      const input = parseInput(resetPasswordSchema, request.body);
      requireEmailFlows();
      refreshCookieOptions();
      await getSecurity().resetPassword(input.token, input.password, deviceContext(request));
      reply.clearCookie(REFRESH_COOKIE, refreshCookieOptions());
      return reply.code(204).send();
    },
  );

  server.get(
    "/devices",
    {
      preHandler: accessTokenPreHandler(getTokens),
      ...documented({
        operationId: "listTrustedDevices",
        tag: "Auth",
        summary: "List the browsers trusted for this account",
        response: "TrustedDevices",
        auth: "bearer",
        errors: protectedErrors,
      }),
    },
    async (request) => {
      if (!request.authUserId) throw new AuthError("UNAUTHORIZED");
      return {
        devices: await getSecurity().listDevices(
          request.authUserId,
          request.cookies[DEVICE_COOKIE],
        ),
      };
    },
  );

  server.delete(
    "/devices/:id",
    {
      onRequest: requireTrustedAuthOrigin,
      preHandler: accessTokenPreHandler(getTokens),
      ...documented({
        operationId: "removeTrustedDevice",
        tag: "Auth",
        summary: "Forget a trusted browser and end its sessions",
        params: idParamsSchema,
        success: 204,
        auth: "bearer",
        errors: {
          ...protectedErrors,
          403: ["ACCOUNT_BLOCKED", "FORBIDDEN_ORIGIN"],
          404: ["DEVICE_NOT_FOUND"],
        },
      }),
    },
    async (request, reply) => {
      if (!request.authUserId) throw new AuthError("UNAUTHORIZED");
      const { id } = parseInput(idParamsSchema, request.params);
      await getSecurity().removeDevice(request.authUserId, id);
      return reply.code(204).send();
    },
  );

  server.post(
    "/sessions/revoke-all",
    {
      bodyLimit: 4096,
      onRequest: requireTrustedAuthOrigin,
      preHandler: accessTokenPreHandler(getTokens),
      ...documented({
        operationId: "signOutEverywhere",
        tag: "Auth",
        summary: "Revoke every refresh session of the account, this one included",
        body: emptyObjectSchema,
        bodyOptional: true,
        success: 204,
        auth: "bearer",
        cookie: "clear",
        errors: { ...protectedErrors, 403: ["ACCOUNT_BLOCKED", "FORBIDDEN_ORIGIN"] },
      }),
    },
    async (request, reply) => {
      if (!request.authUserId) throw new AuthError("UNAUTHORIZED");
      parseInput(emptyObjectSchema, request.body === undefined ? {} : request.body);
      await getSecurity().signOutEverywhere(request.authUserId);
      options.matchmaking?.cancel(request.authUserId);
      reply.clearCookie(REFRESH_COOKIE, refreshCookieOptions());
      return reply.code(204).send();
    },
  );

  server.post(
    "/refresh",
    {
      bodyLimit: 4096,
      onRequest: requireTrustedAuthOrigin,
      ...documented(
        {
          operationId: "refreshSession",
          tag: "Auth",
          summary: "Rotate refresh cookie and issue an access token",
          body: emptyObjectSchema,
          bodyOptional: true,
          response: "AuthCredentials",
          auth: "refresh",
          cookie: "set",
          description:
            "The refresh token is accepted only from the HttpOnly cookie. Invalid refresh credentials clear the cookie. No user object is returned.",
          errors: {
            401: ["INVALID_REFRESH_TOKEN"],
            403: ["FORBIDDEN_ORIGIN", "ACCOUNT_BLOCKED"],
            429: ["RATE_LIMITED"],
            503: ["DATABASE_UNAVAILABLE", "AUTH_UNAVAILABLE"],
          },
        },
        { rateLimit: { max: 30, timeWindow: "1 minute" } },
      ),
    },
    async (request, reply) => {
      parseInput(emptyObjectSchema, request.body === undefined ? {} : request.body);
      refreshCookieOptions();
      const token = request.cookies[REFRESH_COOKIE];
      if (!token) throw new AuthError("INVALID_REFRESH_TOKEN");
      getTokens().verifyRefreshToken(token);
      const result = await getService().refresh(token, deviceContext(request));
      setDeviceCookie(reply, result.deviceToken);
      return sendCredentials(reply, result);
    },
  );

  server.post(
    "/logout",
    {
      bodyLimit: 4096,
      onRequest: requireTrustedAuthOrigin,
      ...documented({
        operationId: "logout",
        tag: "Auth",
        summary: "Revoke the session and clear refresh cookie",
        body: emptyObjectSchema,
        bodyOptional: true,
        success: 204,
        auth: "optionalRefresh",
        cookie: "clear",
        description:
          "Idempotent: missing or invalid refresh credentials still return 204. A valid cookie revokes the session and cancels the queue.",
        errors: { 403: ["FORBIDDEN_ORIGIN"], 503: ["DATABASE_UNAVAILABLE", "AUTH_UNAVAILABLE"] },
      }),
    },
    async (request, reply) => {
      parseInput(emptyObjectSchema, request.body === undefined ? {} : request.body);
      reply.clearCookie(REFRESH_COOKIE, refreshCookieOptions());
      const token = request.cookies[REFRESH_COOKIE];
      if (token) {
        let userId: string;
        try {
          userId = getTokens().verifyRefreshToken(token).sub;
        } catch (error) {
          if (error instanceof AuthError && error.code === "INVALID_REFRESH_TOKEN")
            return reply.code(204).send();
          throw error;
        }
        await getService().logout(token);
        options.matchmaking?.cancel(userId);
      }
      return reply.code(204).send();
    },
  );

  server.get(
    "/me",
    {
      preHandler: accessTokenPreHandler(getTokens),
      ...documented({
        operationId: "getCurrentUser",
        tag: "Auth",
        summary: "Return the current account",
        response: "CurrentUser",
        auth: "bearer",
        errors: { ...protectedErrors, 404: ["USER_NOT_FOUND"] },
      }),
    },
    async (request) => {
      if (!request.authUserId) throw new AuthError("UNAUTHORIZED");
      return { user: await getService().currentUser(request.authUserId) };
    },
  );
}
