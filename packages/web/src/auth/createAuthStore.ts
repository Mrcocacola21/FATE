import { createStore } from "zustand/vanilla";
import { ApiError } from "../api/client";
import type {
  AccountCredentials,
  AuthApi,
  AuthUser,
  LoginInput,
  LoginResult,
  PendingVerification,
  RegisterInput,
} from "./types";
import { type AuthLock, withAuthLock } from "./refreshLock";

export interface AuthState {
  status: "initializing" | "authenticated" | "unauthenticated" | "unavailable";
  user: AuthUser | null;
  accessToken: string | null;
  accessTokenExpiresAt: number | null;
  initialized: boolean;
  error: ApiError | null;
  operation: "login" | "register" | "logout" | null;
  initializeSession(): Promise<void>;
  refreshSession(): Promise<string>;
  getValidAccessToken(): Promise<string | null>;
  /**
   * Resolves with an emailed-code step when this browser is new to the account ("device") or
   * the account's email is not confirmed yet ("email"); null once signed in.
   */
  login(input: LoginInput): Promise<PendingVerification | null>;
  /** With account email on, a new account first confirms its address with an emailed code. */
  register(input: RegisterInput): Promise<PendingVerification | null>;
  /** Signs in with credentials obtained another way (an emailed code or link). */
  completeSignIn(request: () => Promise<AccountCredentials>): Promise<void>;
  logout(): Promise<void>;
  clearSession(): void;
}

export function createAuthStore(api: AuthApi, lock: AuthLock = withAuthLock) {
  let version = 0;
  let refreshFlight: Promise<string> | null = null;
  let initialization: Promise<void> | null = null;
  let mutation: Promise<unknown> | null = null;
  const store = createStore<AuthState>()((set, get) => {
    const clear = () => {
      version++;
      refreshFlight = null;
      set({
        status: "unauthenticated",
        initialized: true,
        accessToken: null,
        accessTokenExpiresAt: null,
        user: null,
        error: null,
      });
    };
    const isCurrent = (expected: number) => {
      if (expected !== version) throw new ApiError("SESSION_CHANGED");
    };
    const refreshSession = (): Promise<string> => {
      if (refreshFlight) return refreshFlight;
      const expected = version;
      const flight = lock(async () => {
        isCurrent(expected);
        const result = await api.refresh();
        isCurrent(expected);
        const user = await api.getMe(result.accessToken);
        isCurrent(expected);
        set({
          accessToken: result.accessToken,
          accessTokenExpiresAt: Date.now() + result.accessTokenExpiresIn * 1000,
          user,
          status: "authenticated",
          initialized: true,
          error: null,
        });
        return result.accessToken;
      })
        .catch((error: unknown) => {
          if (version === expected) {
            const failure = error instanceof ApiError ? error : new ApiError("NETWORK_ERROR");
            const absent =
              failure.status === 401 &&
              ["INVALID_REFRESH_TOKEN", "UNAUTHORIZED"].includes(failure.code);
            version++;
            set({
              accessToken: null,
              accessTokenExpiresAt: null,
              user: null,
              initialized: true,
              status: absent ? "unauthenticated" : "unavailable",
              error: absent ? null : failure,
            });
          }
          throw error;
        })
        .finally(() => {
          if (refreshFlight === flight) refreshFlight = null;
        });
      refreshFlight = flight;
      return flight;
    };
    const initializeSession = (): Promise<void> => {
      if (initialization) return initialization;
      if (get().initialized && get().status !== "unavailable") return Promise.resolve();
      set({ status: "initializing", error: null });
      const flight = refreshSession()
        .then(
          () => undefined,
          () => undefined,
        )
        .finally(() => {
          if (initialization === flight) initialization = null;
        });
      initialization = flight;
      return flight;
    };
    const signIn = (
      kind: "login" | "register",
      request: () => Promise<LoginResult>,
    ): Promise<PendingVerification | null> => {
      if (mutation) return Promise.reject(new ApiError("REQUEST_IN_PROGRESS"));
      const expected = ++version;
      refreshFlight = null;
      set({ operation: kind, error: null });
      const flight = lock(async () => {
        isCurrent(expected);
        const result = await request();
        isCurrent(expected);
        if ("verification" in result)
          return { ...result.verification, purpose: "device" as const };
        if ("emailVerification" in result)
          return { ...result.emailVerification, purpose: "email" as const };
        set({
          accessToken: result.accessToken,
          accessTokenExpiresAt: Date.now() + result.accessTokenExpiresIn * 1000,
          user: result.user,
          status: "authenticated",
          initialized: true,
          error: null,
        });
        return null;
      }).finally(() => {
        if (mutation === flight) {
          mutation = null;
          set({ operation: null });
        }
      });
      mutation = flight;
      return flight;
    };
    const logout = (): Promise<void> => {
      if (get().operation === "logout" && mutation) return mutation.then(() => undefined);
      clear();
      const expected = version;
      set({ operation: "logout" });
      const flight = lock(() => api.logout())
        .catch(() => {
          if (version === expected) set({ error: new ApiError("LOGOUT_FAILED") });
        })
        .finally(() => {
          if (mutation === flight) {
            mutation = null;
            set({ operation: null });
          }
        });
      mutation = flight;
      return flight;
    };
    return {
      status: "initializing",
      user: null,
      accessToken: null,
      accessTokenExpiresAt: null,
      initialized: false,
      error: null,
      operation: null,
      initializeSession,
      refreshSession,
      getValidAccessToken: async () => {
        await initializeSession();
        const state = get();
        if (state.status === "unavailable") throw state.error ?? new ApiError("NETWORK_ERROR");
        if (state.status !== "authenticated") return null;
        if (state.accessToken && (state.accessTokenExpiresAt ?? 0) > Date.now() + 5000)
          return state.accessToken;
        return refreshSession();
      },
      login: (input) => signIn("login", () => api.login(input)),
      register: (input) => signIn("register", () => api.register(input)),
      completeSignIn: (request) => signIn("login", request).then(() => undefined),
      logout,
      clearSession: clear,
    };
  });
  return store;
}

export type AuthStore = ReturnType<typeof createAuthStore>;
