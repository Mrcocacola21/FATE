import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ABILITY_RUNES, ACTION_RUNES } from "../../components/abilityRunes";
import { ABILITY_FRAME_KINDS, SHARED_ABILITY_ICONS, abilityIconStem } from "./registry";

const root = path.dirname(fileURLToPath(import.meta.url));

function webpFiles(): string[] {
  const out: string[] = [];
  for (const folder of fs.readdirSync(root, { withFileTypes: true })) {
    if (!folder.isDirectory()) continue;
    for (const file of fs.readdirSync(path.join(root, folder.name))) {
      if (file.endsWith(".webp")) out.push(`${folder.name}/${file.slice(0, -5)}`);
    }
  }
  return out;
}

test("every rune ability and core action has an engraved icon, and no icon is orphaned", () => {
  const files = webpFiles();
  const abilityStems = new Map<string, string>();
  for (const file of files) {
    const [folder, stem] = file.split("/");
    if (folder === "frames" || folder === "actions") continue;
    assert.ok(!abilityStems.has(stem!), `icon stem ${stem} appears twice`);
    abilityStems.set(stem!, file);
  }

  const used = new Set<string>();
  for (const abilityId of Object.keys(ABILITY_RUNES)) {
    const stem = abilityIconStem(abilityId);
    assert.ok(abilityStems.has(stem), `no icon for ability ${abilityId} (${stem}.webp)`);
    used.add(abilityStems.get(stem)!);
  }
  for (const action of Object.keys(ACTION_RUNES)) {
    const file = `actions/${action}`;
    assert.ok(files.includes(file), `no icon for action ${action}`);
    used.add(file);
  }
  for (const kind of ABILITY_FRAME_KINDS) {
    assert.ok(files.includes(`frames/${kind}`), `no frame for ${kind}`);
    used.add(`frames/${kind}`);
  }

  assert.deepEqual(
    files.filter((file) => !used.has(file)),
    [],
    "icons that no ability uses",
  );
});

test("shared emblems only alias abilities that exist, onto shared files", () => {
  for (const [abilityId, stem] of Object.entries(SHARED_ABILITY_ICONS)) {
    assert.ok(abilityId in ABILITY_RUNES, `${abilityId} is not an ability`);
    assert.ok(
      fs.existsSync(path.join(root, "shared", `${stem}.webp`)),
      `${abilityId} points at missing shared/${stem}.webp`,
    );
  }
});
