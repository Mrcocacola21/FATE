import assert from "node:assert/strict";
import test, { after } from "node:test";
import { BASE_HERO_IDS, HERO_CATALOG } from "./catalog";
import { buildStarterSelection, loadFigureSetState, resetToBaseState } from "./storage";
import { BASE_CLASSES, type HeroCatalog } from "./types";

const KEY = "FATE_FIGURE_SET_SELECTION_V1";
const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const values = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  writable: true,
  value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  },
});
after(() => {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

function assertStarter(selection: Record<string, string>) {
  for (const slot of BASE_CLASSES) {
    const hero = HERO_CATALOG.find((entry) => entry.id === selection[slot]);
    assert(hero, `${slot}: unknown hero ${selection[slot]}`);
    assert.equal(hero.mainClass, slot, `${slot}: ${hero.id} is a ${hero.mainClass}`);
    assert.notEqual(hero.id, BASE_HERO_IDS[slot], `${slot}: starter must not be BASE`);
  }
}

test("starter selection picks a non-BASE hero of the right class from each pool", () => {
  for (const roll of [0, 0.25, 0.5, 0.75, 0.999999, 1]) {
    assertStarter(buildStarterSelection(HERO_CATALOG, () => roll));
  }
  for (let i = 0; i < 200; i += 1) assertStarter(buildStarterSelection(HERO_CATALOG));
});

test("starter selection can reach every non-BASE hero of a class", () => {
  for (const slot of BASE_CLASSES) {
    const pool = HERO_CATALOG.filter(
      (hero) => hero.mainClass === slot && hero.id !== BASE_HERO_IDS[slot],
    ).map((hero) => hero.id);
    const seen = pool.map((_, index) =>
      buildStarterSelection(HERO_CATALOG, () => (index + 0.5) / pool.length)[slot],
    );
    assert.deepEqual(seen, pool);
  }
});

test("a class with only its BASE figure keeps BASE", () => {
  const catalog: HeroCatalog = HERO_CATALOG.filter(
    (hero) => hero.mainClass !== "knight" || hero.id === BASE_HERO_IDS.knight,
  );
  const selection = buildStarterSelection(catalog, () => 0.5);
  assert.equal(selection.knight, BASE_HERO_IDS.knight);
  assert.notEqual(selection.archer, BASE_HERO_IDS.archer);
});

test("a first load saves the starter set and later loads keep it", () => {
  values.clear();
  const first = loadFigureSetState(HERO_CATALOG).selection;
  assertStarter(first);
  assert.deepEqual(JSON.parse(values.get(KEY)!).selection, first);
  for (let i = 0; i < 20; i += 1) {
    assert.deepEqual(loadFigureSetState(HERO_CATALOG).selection, first);
  }
});

test("a saved set, BASE included, is left as it is", () => {
  values.clear();
  values.set(KEY, JSON.stringify(resetToBaseState()));
  assert.deepEqual(loadFigureSetState(HERO_CATALOG).selection, BASE_HERO_IDS);
});
