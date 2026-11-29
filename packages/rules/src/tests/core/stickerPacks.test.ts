import assert from "node:assert/strict";
import {
  BASE_STICKER_EMOTIONS,
  FREE_STICKER_IDS,
  STICKER_IDS,
  STICKER_PACKS,
  STICKER_PACK_IDS,
  isStickerId,
  stickerCatalogProblems,
  stickerEmotion,
  stickerPackOf,
} from "../../cosmetics/stickerPacks";
import { cosmeticOwnedVia, cosmeticUnlock } from "../../cosmetics/unlocks";
import { SHOP_ITEMS } from "../../cosmetics/shop";
import { HERO_CATALOG } from "../../heroes";

export function testStickerPackCatalogIsConsistent(): void {
  assert.deepEqual(stickerCatalogProblems(), []);
  assert.equal(STICKER_PACKS.length, 7);
  for (const pack of STICKER_PACKS) {
    assert.ok(pack.stickers.length >= 20, `${pack.id} has 20+ stickers`);
    for (const emotion of BASE_STICKER_EMOTIONS)
      assert.ok(pack.stickers.includes(`${pack.id}/${emotion}` as never), `${pack.id} has ${emotion}`);
    // Each pack has stickers of its own beyond the shared emotions.
    assert.ok(pack.stickers.length > BASE_STICKER_EMOTIONS.length);
    assert.ok(HERO_CATALOG.some((hero) => hero.id === pack.heroId), `${pack.heroId} is a hero`);
  }
  assert.equal(new Set(STICKER_IDS).size, STICKER_IDS.length, "sticker ids are unique");
}

export function testStickerPackCatalogRejectsBrokenPacks(): void {
  const [odin] = STICKER_PACKS;
  const short = { ...odin!, stickers: odin!.stickers.slice(0, 19) };
  assert.ok(stickerCatalogProblems([short]).some((problem) => problem.includes("only 19")));
  const noThanks = { ...odin!, stickers: odin!.stickers.filter((id) => id !== "odin/thanks") };
  assert.ok(stickerCatalogProblems([noThanks]).some((problem) => problem.includes("no thanks")));
  const twice = { ...odin!, stickers: [...odin!.stickers, odin!.stickers[0]!] };
  assert.ok(stickerCatalogProblems([twice]).some((problem) => problem.includes("twice")));
}

export function testStickersAreFreeOrComeWithTheirPack(): void {
  for (const id of FREE_STICKER_IDS) {
    assert.equal(cosmeticUnlock("sticker", id), "free");
    assert.equal(stickerPackOf(id), undefined);
    assert.equal(cosmeticOwnedVia("sticker", id), undefined);
  }
  assert.equal(cosmeticUnlock("sticker", "loki/illusory-double"), "pack");
  assert.equal(stickerPackOf("loki/illusory-double"), "loki");
  assert.equal(stickerEmotion("loki/illusory-double"), "illusory-double");
  assert.deepEqual(cosmeticOwnedVia("sticker", "loki/thanks"), { kind: "pack", id: "loki" });
  assert.deepEqual(cosmeticOwnedVia("pack", "loki"), { kind: "pack", id: "loki" });
  assert.equal(isStickerId("loki/gungnir"), false, "a pack has only its own stickers");
  assert.equal(cosmeticOwnedVia("sticker", "loki/gungnir"), undefined);
  // Every pack is sold, once, at the same price; no single sticker is.
  for (const id of STICKER_PACK_IDS) {
    assert.equal(cosmeticUnlock("pack", id), "shop");
    const lots = SHOP_ITEMS.filter((entry) => entry.kind === "pack" && entry.id === id);
    assert.equal(lots.length, 1);
    assert.equal(lots[0]!.price, 1500);
  }
  assert.ok(SHOP_ITEMS.some((entry) => entry.kind === "pack" && entry.shelf === "permanent"));
  assert.ok(SHOP_ITEMS.some((entry) => entry.kind === "pack" && entry.shelf === "rotating"));
  assert.ok(SHOP_ITEMS.every((entry) => entry.kind !== "sticker"));
}
