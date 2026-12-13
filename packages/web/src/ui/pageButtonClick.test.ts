import assert from "node:assert/strict";
import test from "node:test";
import { pageButtonFor, PAGE_BUTTON_SELECTOR, SILENT_AREA_SELECTOR } from "./pageButtonClick";

/** A stand-in element: `closest` answers from the selectors its ancestors would match. */
const element = (matches: string[], control: Record<string, unknown> = {}) => ({
  closest: (selector: string) => {
    const parts = selector.split(",");
    return matches.some((match) => parts.includes(match))
      ? { getAttribute: () => null, ...control }
      : null;
  },
});

test("a press on a page button sounds; links, fields and plain page do not", () => {
  assert.ok(pageButtonFor(element(["button"])), "a button");
  assert.ok(pageButtonFor(element(["[role='tab']"])), "a tab");
  assert.ok(pageButtonFor(element(["[role='radio']"])), "a segment or mode card");
  assert.ok(pageButtonFor(element(["[role='switch']"])), "a toggle");
  assert.equal(pageButtonFor(element([])), null, "plain page space");
  assert.equal(pageButtonFor(element(["a[href]"])), null, "a link");
  assert.equal(pageButtonFor(element(["input"])), null, "a text field");
  assert.equal(pageButtonFor(null), null);
});

test("the sidebar, the bottom bar, the battlefield and disabled controls stay silent", () => {
  assert.equal(pageButtonFor(element(["button", ".shell-sidebar"])), null, "the sidebar");
  assert.equal(pageButtonFor(element(["button", ".mobile-bottom-nav"])), null, "the bottom bar");
  assert.equal(pageButtonFor(element(["button", ".battlefield-frame"])), null, "the battlefield");
  assert.equal(pageButtonFor(element(["button", "[data-no-click-sfx]"])), null, "an opt-out");
  assert.equal(pageButtonFor(element(["button"], { disabled: true })), null, "disabled");
  assert.equal(
    pageButtonFor(
      element(["button"], {
        getAttribute: (name: string) => (name === "aria-disabled" ? "true" : null),
      }),
    ),
    null,
    "aria-disabled",
  );
  assert.ok(PAGE_BUTTON_SELECTOR.split(",").includes("button"));
  assert.ok(SILENT_AREA_SELECTOR.split(",").includes(".shell-sidebar"));
});
