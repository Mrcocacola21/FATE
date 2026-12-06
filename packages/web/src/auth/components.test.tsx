import React from "react";
import assert from "node:assert/strict";
import test from "node:test";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { MemoryRouter, useLocation } from "react-router";
import { authStore } from "./authStore";
import { RequireAuth } from "./RequireAuth";
import { LoginPage } from "../pages/LoginPage";
import { RegisterPage } from "../pages/RegisterPage";
import { ApiError } from "../api/client";
import { getLanguage, setLanguage } from "../i18n";
import { getTheme } from "../theme";

const originalState = authStore.getState();
const user = {
  id: "test-user",
  username: "Player",
  email: "player@example.test",
  role: "USER" as const,
  displayName: null,
  avatarUrl: null,
  createdAt: "2026-10-02T00:00:00Z",
};
function reset() {
  authStore.setState({ ...originalState, status: "unauthenticated", initialized: true }, true);
  setLanguage("en", { setItem: () => undefined });
}
function LocationProbe() {
  return <span data-testid="location">{useLocation().pathname}</span>;
}
function mount(component: React.ReactNode, path = "/login") {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <MemoryRouter initialEntries={[path]}>
        {component}
        <LocationProbe />
      </MemoryRouter>,
    );
  });
  return renderer;
}
async function submit(renderer: ReactTestRenderer, fields: Record<string, string>) {
  const original = globalThis.FormData;
  class TestFormData {
    get(name: string) {
      return fields[name] ?? null;
    }
  }
  Object.defineProperty(globalThis, "FormData", { configurable: true, value: TestFormData });
  try {
    await act(async () => {
      await renderer.root
        .findByType("form")
        .props.onSubmit({ preventDefault() {}, currentTarget: { reset() {} } });
    });
  } finally {
    Object.defineProperty(globalThis, "FormData", { configurable: true, value: original });
  }
  await settled(renderer);
}
/**
 * The form calls its handler as `void onSubmit(event)`, so awaiting the prop does not wait for
 * the sign-in to finish (the request, then `gatherApp`). Wait until the form is no longer busy.
 */
async function settled(renderer: ReactTestRenderer) {
  const deadline = Date.now() + 20_000;
  const busy = () =>
    renderer.root.findAllByType("form").some((form) => form.props["aria-busy"] === true);
  while (busy()) {
    assert.ok(Date.now() < deadline, "the sign-in never settled");
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));
  }
}

test("login renders accessible fields and submits only email/password", async () => {
  reset();
  let submitted: unknown;
  authStore.setState({
    login: async (input) => {
      submitted = input;
      authStore.setState({ status: "authenticated", user, accessToken: "token" });
      return null;
    },
  });
  const renderer = mount(<LoginPage />);
  try {
    assert.equal(renderer.root.findByProps({ name: "email" }).props.type, "email");
    assert.equal(
      renderer.root.findByProps({ name: "password" }).props.autoComplete,
      "current-password",
    );
    await submit(renderer, { email: user.email, password: " password " });
    assert.deepEqual(submitted, { email: user.email, password: " password " });
    assert.equal(authStore.getState().status, "authenticated");
    assert.equal(renderer.root.findByProps({ "data-testid": "location" }).children.join(""), "/");
  } finally {
    act(() => renderer.unmount());
    reset();
  }
});

test("login shows a localized generic credentials error", async () => {
  reset();
  authStore.setState({
    login: async () => {
      throw new ApiError("INVALID_CREDENTIALS", 401);
    },
  });
  const renderer = mount(<LoginPage />);
  try {
    await submit(renderer, { email: user.email, password: "password" });
    assert.equal(
      renderer.root.findByProps({ role: "alert" }).children.join(""),
      "Invalid email or password.",
    );
  } finally {
    act(() => renderer.unmount());
    reset();
  }
});

test("failed server logout is visible on the login route and can be retried", async () => {
  reset();
  let retried = 0;
  authStore.setState({
    error: new ApiError("LOGOUT_FAILED"),
    logout: async () => {
      retried++;
      authStore.setState({ error: null });
    },
  });
  const renderer = mount(<LoginPage />);
  try {
    assert.match(
      renderer.root.findByProps({ role: "alert" }).children.join(""),
      /server could not confirm sign out/,
    );
    const retry = renderer.root
      .findAllByType("button")
      .find((button) => button.children.join("") === "Retry sign out");
    assert(retry);
    await act(async () => {
      await retry.props.onClick();
    });
    assert.equal(retried, 1);
    assert.equal(authStore.getState().error, null);
  } finally {
    act(() => renderer.unmount());
    reset();
  }
});

test("form prevents two submissions in the same render cycle", async () => {
  reset();
  let calls = 0;
  let finish!: () => void;
  authStore.setState({
    login: () => {
      calls++;
      return new Promise<null>((resolve) => {
        finish = () => resolve(null);
      });
    },
  });
  const renderer = mount(<LoginPage />);
  const original = globalThis.FormData;
  class TestFormData {
    get(name: string) {
      return name === "email" ? user.email : "password";
    }
  }
  Object.defineProperty(globalThis, "FormData", { configurable: true, value: TestFormData });
  try {
    await act(async () => {
      const onSubmit = renderer.root.findByType("form").props.onSubmit;
      const event = { preventDefault() {}, currentTarget: { reset() {} } };
      onSubmit(event);
      onSubmit(event);
    });
    assert.equal(calls, 1);
    assert.equal(renderer.root.findByProps({ type: "submit" }).props.disabled, true);
    await act(async () => {
      finish();
    });
  } finally {
    Object.defineProperty(globalThis, "FormData", { configurable: true, value: original });
    act(() => renderer.unmount());
    reset();
  }
});

test("register validates confirmation and never sends it to the backend", async () => {
  reset();
  let calls = 0;
  let submitted: unknown;
  authStore.setState({
    register: async (input) => {
      calls++;
      submitted = input;
      authStore.setState({ status: "authenticated", user, accessToken: "token" });
      return null;
    },
  });
  const renderer = mount(<RegisterPage />, "/register");
  try {
    assert.equal(renderer.root.findByProps({ name: "username" }).props.autoComplete, "username");
    assert.equal(
      renderer.root.findByProps({ name: "confirmation" }).props.autoComplete,
      "new-password",
    );
    await submit(renderer, {
      email: user.email,
      username: "Player",
      password: "password",
      confirmation: "different",
    });
    assert.equal(calls, 0);
    assert.equal(
      renderer.root.findByProps({ role: "alert" }).children.join(""),
      "Passwords do not match.",
    );
    await submit(renderer, {
      email: user.email,
      username: "Player",
      password: "password",
      confirmation: "password",
    });
    assert.equal(calls, 1);
    // The guest's current UI language/theme seed the new profile; confirmation stays local.
    assert.deepEqual(submitted, {
      email: user.email,
      username: "Player",
      password: "password",
      preferredLanguage: getLanguage(),
      preferredTheme: getTheme(),
    });
    assert.equal(authStore.getState().status, "authenticated");
  } finally {
    act(() => renderer.unmount());
    reset();
  }
});

test("registration maps duplicate email and username errors", async () => {
  for (const [code, message] of [
    ["EMAIL_ALREADY_REGISTERED", "An account with this email already exists."],
    ["USERNAME_ALREADY_TAKEN", "This username is already taken."],
  ]) {
    reset();
    authStore.setState({
      register: async () => {
        throw new ApiError(code, 409);
      },
    });
    const renderer = mount(<RegisterPage />, "/register");
    try {
      await submit(renderer, {
        email: user.email,
        username: "Player",
        password: "password",
        confirmation: "password",
      });
      assert.equal(renderer.root.findByProps({ role: "alert" }).children.join(""), message);
    } finally {
      act(() => renderer.unmount());
      reset();
    }
  }
});

test("sign-up shows each refusal under its own field", async () => {
  const signUp = {
    email: user.email,
    username: "Player",
    password: "lantern-hills",
    confirmation: "lantern-hills",
  };
  const cases: [Record<string, string>, ApiError | null, string, string][] = [
    [{ username: "x" }, null, "username", "3–32 characters: Latin letters, digits, _ or -."],
    [{ email: "nobody" }, null, "email", "Enter a valid email address, like name@example.com."],
    [{ password: "short", confirmation: "short" }, null, "password", "Use at least 8 characters."],
    [{ confirmation: "other" }, null, "confirmation", "Passwords do not match."],
    [
      {},
      new ApiError("EMAIL_UNDELIVERABLE", 400),
      "email",
      "This email domain cannot receive mail. Check the address for typos.",
    ],
    [{}, new ApiError("USERNAME_ALREADY_TAKEN", 409), "username", "This username is already taken."],
    [
      {},
      new ApiError("PASSWORD_TOO_COMMON", 400),
      "password",
      "This password is one of the most common ones. Choose something less predictable.",
    ],
    [
      {},
      new ApiError("PASSWORD_MATCHES_IDENTITY", 400),
      "password",
      "The password must not contain your email or username.",
    ],
  ];
  for (const [fields, failure, name, message] of cases) {
    reset();
    let calls = 0;
    authStore.setState({
      register: async () => {
        calls++;
        if (failure) throw failure;
        return null;
      },
    });
    const renderer = mount(<RegisterPage />, "/register");
    try {
      await submit(renderer, { ...signUp, ...fields });
      assert.equal(calls, failure ? 1 : 0, message);
      const alert = renderer.root.findByProps({ role: "alert" });
      assert.equal(alert.children.join(""), message);
      assert.equal(alert.props.id, `auth-${name}-error`);
      const input = renderer.root.findByProps({ name });
      assert.equal(input.props["aria-invalid"], true, name);
      assert.match(input.props["aria-describedby"], new RegExp(`auth-${name}-error`));
      for (const other of ["email", "username", "password", "confirmation"].filter((n) => n !== name))
        assert.equal(renderer.root.findByProps({ name: other }).props["aria-invalid"], false, other);
    } finally {
      act(() => renderer.unmount());
      reset();
    }
  }
});

test("a new account asks for the emailed code on the cover", async () => {
  reset();
  authStore.setState({
    register: async () => ({
      challengeId: "c1",
      email: "pl****@example.test",
      expiresIn: 900,
      purpose: "email" as const,
    }),
  });
  const renderer = mount(<RegisterPage />, "/register");
  try {
    await submit(renderer, {
      email: user.email,
      username: "Player",
      password: "lantern-hills",
      confirmation: "lantern-hills",
    });
    assert.equal(renderer.root.findByType("h1").children.join(""), "Confirm your email");
    const text = JSON.stringify(renderer.toJSON());
    assert.match(text, /pl\*\*\*\*@example\.test/);
    assert.equal(renderer.root.findByProps({ name: "code" }).props.autoComplete, "one-time-code");
    assert.doesNotMatch(text, /I confirmed with the link/);
    assert.match(text, /Back to sign up/);
  } finally {
    act(() => renderer.unmount());
    reset();
  }
});

test("login displays blocked accounts and marks canonical validation field paths", async () => {
  for (const code of ["ACCOUNT_BLOCKED", "VALIDATION_ERROR"]) {
    reset();
    authStore.setState({ login: async () => {
      throw new ApiError(code, code === "ACCOUNT_BLOCKED" ? 403 : 400, "Backend fallback", {
        fields: [{ path: "email", message: "Invalid value." }],
      });
    } });
    const renderer = mount(<LoginPage />);
    try {
      await submit(renderer, { email: user.email, password: "password" });
      const message = renderer.root.findByProps({ role: "alert" }).children.join("");
      assert.match(message, code === "ACCOUNT_BLOCKED" ? /account is blocked/ : /Check your email, username and password/);
      assert.equal(renderer.root.findByProps({ name: "email" }).props["aria-invalid"], code === "VALIDATION_ERROR");
      assert.equal(renderer.root.findByProps({ name: "password" }).props["aria-invalid"], false);
    } finally { act(() => renderer.unmount()); reset(); }
  }
});

test("protected route waits during initialization, shows guests the way in and renders signed-in content", () => {
  for (const status of [
    "initializing",
    "unauthenticated",
    "authenticated",
    "unavailable",
  ] as const) {
    reset();
    authStore.setState({ status, user: status === "authenticated" ? user : null });
    const renderer = mount(
      <RequireAuth>
        <span data-testid="protected">{"Protected"}</span>
      </RequireAuth>,
      "/account",
    );
    try {
      assert.equal(
        renderer.root.findAllByProps({ "data-testid": "protected" }).length,
        status === "authenticated" ? 1 : 0,
      );
      // A guest stays on the page and is shown the way in, rather than sent to the cover.
      assert.equal(
        renderer.root.findByProps({ "data-testid": "location" }).children.join(""),
        "/account",
      );
      assert.equal(
        renderer.root.findAllByProps({ "data-testid": "sign-in-gate" }).length,
        status === "unauthenticated" ? 1 : 0,
      );
    } finally {
      act(() => renderer.unmount());
      reset();
    }
  }
});

test("logging out removes protected profile content", async () => {
  reset();
  authStore.setState({
    status: "authenticated",
    user,
    accessToken: "token",
    logout: async () => {
      authStore.setState({ status: "unauthenticated", user: null, accessToken: null });
    },
  });
  const renderer = mount(
    <RequireAuth>
      <section data-testid="profile-page">{"Profile"}</section>
    </RequireAuth>,
    "/profile",
  );
  try {
    assert.equal(renderer.root.findAllByProps({ "data-testid": "profile-page" }).length, 1);
    await act(async () => {
      await authStore.getState().logout();
    });
    assert.equal(renderer.root.findAllByProps({ "data-testid": "profile-page" }).length, 0);
    assert.equal(
      renderer.root.findByProps({ "data-testid": "location" }).children.join(""),
      "/login",
    );
  } finally {
    act(() => renderer.unmount());
    reset();
  }
});
