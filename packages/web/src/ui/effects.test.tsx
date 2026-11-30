import assert from "node:assert/strict";
import test from "node:test";
import { act, create } from "react-test-renderer";
import { setLanguage } from "../i18n";
import { EffectsSetting } from "./EffectsSetting";
import {
  autoEffectsLevel,
  getEffectsChoice,
  getEffectsLevel,
  parseEffectsChoice,
  setEffectsChoice,
} from "./effects";

test("an unknown or missing stored value means auto", () => {
  assert.equal(parseEffectsChoice("light"), "light");
  assert.equal(parseEffectsChoice("off"), "off");
  assert.equal(parseEffectsChoice("full"), "full");
  assert.equal(parseEffectsChoice(null), "auto");
  assert.equal(parseEffectsChoice("simple"), "auto");
});

test("a chosen level is the level; auto follows the device", () => {
  setEffectsChoice("light");
  assert.equal(getEffectsLevel(), "light");
  setEffectsChoice("off");
  assert.equal(getEffectsLevel(), "off");
  setEffectsChoice("auto");
  assert.equal(getEffectsLevel(), autoEffectsLevel());
});

test("the setting is a radio group of auto, full, light and off", () => {
  setLanguage("en", null);
  setEffectsChoice("auto");
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(<EffectsSetting />);
  });
  try {
    const group = renderer.root.findByProps({ role: "radiogroup" });
    const radios = group.findAllByProps({ role: "radio" });
    assert.deepEqual(
      radios.map((radio) => [radio.children.join(""), radio.props["aria-checked"]]),
      [
        ["Auto", true],
        ["Full", false],
        ["Light", false],
        ["Off", false],
      ],
    );
    act(() => radios[2].props.onClick());
    assert.equal(getEffectsChoice(), "light");
    act(() =>
      group.findAllByProps({ role: "radio" })[2].props.onKeyDown({
        key: "ArrowRight",
        preventDefault() {},
        currentTarget: { parentElement: null },
      }),
    );
    assert.equal(getEffectsChoice(), "off");
  } finally {
    act(() => renderer.unmount());
    setEffectsChoice("auto");
  }
});
