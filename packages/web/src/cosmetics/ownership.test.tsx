import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { ReactElement } from "react";
import { authStore } from "../auth/authStore";
import { essenceApi, parseEssenceWallet, parseInventory } from "../api/essenceApi";
import { profileApi } from "../api/profileApi";
import { setLanguage } from "../i18n";
import { SealPicker } from "../seals/SealPicker";
import { FramePicker } from "../figures/FramePicker";
import { CosmeticPicker } from "./CosmeticPicker";
import { refreshOwnership, resetOwnership } from "./ownership";
import { DEFAULT_SEAL } from "../seals/seals";

const user = {
  id: "owner-1",
  username: "Owner",
  displayName: null,
  avatarUrl: null,
  email: "owner@example.test",
  role: "USER" as const,
  createdAt: "2026-11-28T00:00:00Z",
};

/** Rendered with effects and live stores, as in the app. */
function lockedIn(element: ReactElement) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(element);
  });
  const locked = (testId: string) => {
    const [button] = renderer.root.findAll(
      (node) => node.type === "button" && node.props["data-testid"] === testId,
    );
    assert(button, testId);
    return button.props["data-locked"] !== undefined;
  };
  return { locked, unmount: () => act(() => renderer.unmount()) };
}

/** The card for one item and whether it is drawn locked. */
function card(html: string, testId: string) {
  const match = html.match(new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>`));
  assert(match, testId);
  return { locked: /data-locked="/.test(match[0]), tag: match[0] };
}

test("essence responses parse, and unknown kinds or broken rows are dropped", () => {
  assert.deepEqual(
    parseEssenceWallet({
      essence: {
        balance: 120,
        transactions: [
          { id: "t1", amount: 100, balanceAfter: 120, reason: "DAILY", createdAt: "x" },
          { id: "t2", amount: "lots" },
        ],
      },
    }),
    {
      balance: 120,
      transactions: [{ id: "t1", amount: 100, balanceAfter: 120, reason: "DAILY", createdAt: "x" }],
    },
  );
  assert.throws(() => parseEssenceWallet({ essence: { balance: -1, transactions: [] } }));
  assert.deepEqual(
    parseInventory({
      inventory: {
        items: [
          { kind: "dice", itemId: "amber", source: "SHOP", acquiredAt: "x" },
          { kind: "emote", itemId: "wave", source: "SHOP", acquiredAt: "x" },
        ],
      },
    }).map((item) => item.itemId),
    ["amber"],
  );
});

test("a guest sees earned and shop items locked, with how to unlock them", () => {
  setLanguage("en", null);
  authStore.setState({ status: "unauthenticated", user: null });
  resetOwnership();
  assert.equal(DEFAULT_SEAL, "crimson-eagle");
  const seals = renderToStaticMarkup(<SealPicker />);
  assert.equal(card(seals, "seal-crimson-eagle").locked, false);
  assert.equal(card(seals, "seal-crimson-star").locked, true);
  assert.match(card(seals, "seal-sovereign-sun").tag, /title="Unlocked by an achievement"/);
  assert.match(card(seals, "seal-serpent").tag, /data-locked="shop"/);
  const frames = renderToStaticMarkup(<FramePicker previewHeroId="guts" />);
  assert.equal(card(frames, "frame-none").locked, false);
  assert.equal(card(frames, "frame-moon-gold").locked, false);
  assert.match(card(frames, "frame-bone-thorns").tag, /data-locked="shop"/);
  assert.match(card(frames, "frame-bone-thorns").tag, /aria-disabled="true"/);
  assert.match(frames, /Shop/);
  const dice = renderToStaticMarkup(<CosmeticPicker kind="dice" />);
  assert.equal(card(dice, "cosmetic-dice-none").locked, false, "bone is the default");
  assert.equal(card(dice, "cosmetic-dice-obsidian").locked, false);
  assert.match(card(dice, "cosmetic-dice-amber").tag, /data-locked="shop"/);
  assert.match(card(dice, "cosmetic-dice-moonsilver").tag, /data-locked="achievement"/);
  const titles = renderToStaticMarkup(<CosmeticPicker kind="title" />);
  assert.equal(card(titles, "cosmetic-title-wanderer").locked, false);
  assert.equal(card(titles, "cosmetic-title-iron-oath").locked, true);
});

test("a signed-in player's own items unlock once their inventory arrives", async () => {
  const original = { ...essenceApi };
  const originalProfile = { ...profileApi };
  // The pickers also read the profile; left pending, it neither signs out nor changes a choice.
  Object.assign(profileApi, { getOwn: () => new Promise(() => undefined) });
  Object.assign(essenceApi, {
    wallet: async () => ({ balance: 1500, transactions: [] }),
    inventory: async () => [
      { kind: "seal", itemId: "crimson-star", source: "GRANDFATHERED", acquiredAt: "x" },
      { kind: "dice", itemId: "amber", source: "SHOP", acquiredAt: "x" },
    ],
  });
  try {
    authStore.setState({ status: "authenticated", user });
    resetOwnership();
    // Before the inventory arrives nothing is drawn locked; the server still decides.
    let seals = lockedIn(<SealPicker />);
    assert.equal(seals.locked("seal-serpent"), false);
    await act(() => refreshOwnership(user.id));
    // Node has no global event target to announce the change, so draw the tab again.
    seals.unmount();
    seals = lockedIn(<SealPicker />);
    assert.equal(seals.locked("seal-crimson-star"), false);
    assert.equal(seals.locked("seal-serpent"), true);
    seals.unmount();
    const dice = lockedIn(<CosmeticPicker kind="dice" />);
    assert.equal(dice.locked("cosmetic-dice-amber"), false);
    assert.equal(dice.locked("cosmetic-dice-runestone"), true);
    dice.unmount();
    // Another account sees none of it until its own inventory arrives.
    Object.assign(essenceApi, { inventory: async () => [] });
    act(() => authStore.setState({ user: { ...user, id: "owner-2" } }));
    await act(() => refreshOwnership("owner-2"));
    seals = lockedIn(<SealPicker />);
    assert.equal(seals.locked("seal-crimson-star"), true);
    seals.unmount();
  } finally {
    Object.assign(essenceApi, original);
    Object.assign(profileApi, originalProfile);
    authStore.setState({ status: "unauthenticated", user: null });
    resetOwnership();
  }
});
