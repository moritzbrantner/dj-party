import assert from "node:assert/strict";
import test from "node:test";

import { SHORTCUTS, shortcutForKey } from "./shortcuts.js";

const press = (key, extra = {}) => ({
  key,
  repeat: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  defaultPrevented: false,
  ...extra,
});
const page = { typing: false, usesArrows: false };

test("every shortcut has its own key", () => {
  assert.equal(new Set(SHORTCUTS.map((shortcut) => shortcut.key)).size, SHORTCUTS.length);
});

test("letters work in either case and on a focused slider", () => {
  assert.equal(shortcutForKey(press("q"), page).action.click, "#deck-a-play");
  assert.equal(shortcutForKey(press("P"), { ...page, usesArrows: true }).action.click, "#deck-b-play");
});

test("typing and browser shortcuts are left alone", () => {
  assert.equal(shortcutForKey(press("q"), { ...page, typing: true }), null);
  assert.equal(shortcutForKey(press("r", { ctrlKey: true }), page), null);
  assert.equal(shortcutForKey(press("w", { metaKey: true }), page), null);
});

test("holding a key repeats the crossfader but never play", () => {
  assert.equal(shortcutForKey(press("q", { repeat: true }), page), null);
  assert.equal(shortcutForKey(press("ArrowRight", { repeat: true }), page).action.crossfader, 10);
});

test("arrow keys on a focused slider stay with that slider", () => {
  assert.equal(shortcutForKey(press("ArrowLeft"), { ...page, usesArrows: true }), null);
});
