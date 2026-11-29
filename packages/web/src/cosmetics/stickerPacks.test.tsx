import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { act, create } from "react-test-renderer";
import { MemoryRouter } from "react-router";
import type { ReactElement } from "react";
import { authStore } from "../auth/authStore";
import { essenceApi } from "../api/essenceApi";
import { getLocaleText, setLanguage } from "../i18n";
import { localeRegistry } from "../i18n/registry";
import {
  STICKER_IDS,
  STICKER_PACKS,
  packLabelKey,
  packPreview,
  stickerArt,
  stickerLabelKey,
} from "./catalog";
import { StickerCase, StickerImage } from "./StickerPicker";
import { StickerCollection } from "./StickerCollection";
import { refreshOwnership, resetOwnership } from "./ownership";
import { cosmeticLabelKey } from "./CosmeticItem";

const routed = (element: ReactElement) => <MemoryRouter>{element}</MemoryRouter>;
const noop = () => undefined;

test("every pack sticker has its art: a 320 px WebP named after it", () => {
  const folder = fileURLToPath(new URL("../assets/stickers/", import.meta.url));
  for (const pack of STICKER_PACKS)
    for (const sticker of pack.stickers) {
      const file = path.join(folder, `${sticker}.webp`);
      assert.ok(existsSync(file), `${sticker}.webp`);
      const bytes = readFileSync(file);
      // A WebP file: RIFF....WEBP.
      assert.equal(bytes.toString("ascii", 0, 4), "RIFF", sticker);
      assert.equal(bytes.toString("ascii", 8, 12), "WEBP", sticker);
      assert.ok(bytes.length < 120_000, `${sticker} is small enough for the picker`);
    }
  const extra = readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) =>
      readdirSync(path.join(folder, entry.name)).map((file) => `${entry.name}/${file.replace(/\.webp$/, "")}`),
    )
    .filter((sticker) => !(STICKER_IDS as readonly string[]).includes(sticker));
  assert.deepEqual(extra, [], "no art for a sticker the catalog does not have");
});

test("every sticker and every pack has a name in every language", () => {
  for (const locale of localeRegistry) {
    for (const sticker of STICKER_IDS)
      assert.ok(getLocaleText(locale.code, stickerLabelKey(sticker))?.trim(), `${locale.code} ${sticker}`);
    for (const pack of STICKER_PACKS) {
      assert.ok(getLocaleText(locale.code, packLabelKey(pack.id))?.trim(), `${locale.code} ${pack.id}`);
      assert.equal(cosmeticLabelKey("pack", pack.id), packLabelKey(pack.id));
    }
  }
  // The same emotion shares a name across packs; a hero's own sticker has its own.
  assert.equal(stickerLabelKey("odin/thanks"), stickerLabelKey("loki/thanks"));
  assert.equal(stickerLabelKey("odin/thanks"), "cosmetics.emotion.thanks");
  assert.equal(stickerLabelKey("odin/one-eyed-wink"), "cosmetics.packSticker.odin.oneEyedWink");
  assert.equal(stickerLabelKey("well-played"), "cosmetics.sticker.wellPlayed");
});

test("a pack sticker without art yet falls back to its hero, named for the reader", () => {
  setLanguage("en", null);
  assert.ok(stickerArt("greetings"), "the free stickers have art");
  // Outside Vite no pack art is found, as before the art is drawn.
  assert.equal(stickerArt("odin/gungnir"), null);
  const html = renderToStaticMarkup(<StickerImage sticker="odin/gungnir" />);
  assert.match(html, /role="img"/);
  assert.match(html, /aria-label="Odin: Gungnir"/);
  assert.match(html, /data-pack="odin"/);
  assert.equal(renderToStaticMarkup(<StickerImage sticker="odin/not-a-sticker" />), "");
  assert.equal(packPreview("loki").length, 4);
  assert.ok(packPreview("loki").every((sticker) => sticker.startsWith("loki/")));
});

test("a guest's sticker case sends the free set and shows packs locked with the way to the Shop", () => {
  setLanguage("en", null);
  authStore.setState({ status: "unauthenticated", user: null });
  resetOwnership();
  const free = renderToStaticMarkup(routed(<StickerCase tab="free" onTab={noop} onPick={noop} />));
  assert.match(free, /<button[^>]*data-testid="sticker-greetings"/);
  assert.match(free, /data-locked="pack"[^>]*data-testid="sticker-tab-odin"/);
  assert.doesNotMatch(free, /sticker-pack-locked/);
  const odin = renderToStaticMarkup(routed(<StickerCase tab="odin" onTab={noop} onPick={noop} />));
  assert.match(odin, /data-testid="sticker-pack-locked"/);
  assert.match(odin, /href="\/shop"/);
  assert.match(odin, /Odin — stickers: 21/);
  assert.doesNotMatch(odin, /<button[^>]*data-testid="sticker-odin\//, "a locked pack sends nothing");
  assert.match(odin, /<span[^>]*data-testid="sticker-odin\/gungnir"/);
});

test("a bought pack opens in the case and leads the Regalia sticker page", async () => {
  setLanguage("en", null);
  const original = { ...essenceApi };
  Object.assign(essenceApi, {
    wallet: async () => ({ balance: 0, transactions: [] }),
    inventory: async () => [{ kind: "pack", itemId: "loki", source: "SHOP", acquiredAt: "x" }],
  });
  const user = {
    id: "packs-1",
    username: "Packs",
    displayName: null,
    avatarUrl: null,
    email: "packs@example.test",
    role: "USER" as const,
    createdAt: "2026-11-29T00:00:00Z",
  };
  try {
    authStore.setState({ status: "authenticated", user });
    resetOwnership();
    await act(() => refreshOwnership(user.id));
    const picked: string[] = [];
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(
        routed(<StickerCase tab="loki" onTab={noop} onPick={(sticker) => picked.push(sticker)} />),
      );
    });
    const button = renderer.root.find(
      (node) => node.type === "button" && node.props["data-testid"] === "sticker-loki/loaded-dice",
    );
    act(() => button.props.onClick());
    assert.deepEqual(picked, ["loki/loaded-dice"]);
    assert.equal(
      renderer.root.findAll((node) => node.props["data-testid"] === "sticker-pack-locked").length,
      0,
    );
    const odinTab = renderer.root.find(
      (node) => node.type === "button" && node.props["data-testid"] === "sticker-tab-odin",
    );
    assert.equal(odinTab.props["data-locked"], "pack");
    act(() => renderer.unmount());

    // Rendered live: the static renderer reads no store and would show every pack as loading.
    let page!: ReturnType<typeof create>;
    act(() => {
      page = create(routed(<StickerCollection />));
    });
    const sets = page.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        typeof node.props["data-testid"] === "string" &&
        node.props["data-testid"].startsWith("sticker-set-"),
    );
    const order = sets.map((node) => String(node.props["data-testid"]).slice("sticker-set-".length));
    assert.deepEqual(order.slice(0, 2), ["free", "loki"], "owned packs come first");
    assert.equal(order.length, 1 + STICKER_PACKS.length);
    assert.equal(sets.find((node) => node.props["data-testid"] === "sticker-set-odin")?.props["data-locked"], "pack");
    assert.equal(sets.find((node) => node.props["data-testid"] === "sticker-set-loki")?.props["data-locked"], undefined);
    act(() => page.unmount());
  } finally {
    Object.assign(essenceApi, original);
    authStore.setState({ status: "unauthenticated", user: null });
    resetOwnership();
  }
});
