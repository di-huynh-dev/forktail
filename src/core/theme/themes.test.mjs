import test from "node:test";
import assert from "node:assert/strict";
import {
  contrastRatio,
  mixColors,
  onLaneInk,
  onLaneVar,
  readableTone,
  textSurfaces,
  textTones,
  themeLanes,
  themes,
} from "./themes.ts";

test("contrast ratio follows WCAG 2", () => {
  assert.equal(contrastRatio("#000000", "#ffffff"), 21);
  assert.equal(contrastRatio("#777777", "#777777"), 1);
});

test("labels filled with any lane color of any theme keep readable text", () => {
  for (const theme of themes) {
    for (const lane of themeLanes(theme)) {
      const ink = onLaneInk(lane, theme.bg, theme.text);
      assert.ok(contrastRatio(lane, ink) >= 4.5, `${theme.id} ${lane} on ${ink}`);
    }
  }
});

test("lane ink prefers the theme colors and falls back to black or white", () => {
  assert.equal(onLaneInk("#57c3a4", "#1c1c1e", "#ececec"), "#1c1c1e");
  assert.equal(onLaneInk("#0969da", "#ffffff", "#1f2328"), "#ffffff");
  assert.equal(onLaneInk("#ea76cb", "#eff1f5", "#4c4f69"), "#000000");
});

test("lane variables pair with their ink variables", () => {
  assert.equal(onLaneVar("var(--lane-3)"), "var(--on-lane-3)");
  assert.equal(onLaneVar("var(--lane-muted)"), undefined);
});

test("colored text of every theme is readable on every surface it is used on", () => {
  for (const theme of themes) {
    for (const tone of textTones) {
      const surfaces = textSurfaces(theme, theme[tone]);
      const color = readableTone(theme[tone], surfaces, theme.mode);
      for (const surface of surfaces)
        assert.ok(contrastRatio(color, surface) >= 4.5, `${theme.id} ${tone} ${color} on ${surface}`);
    }
  }
});

test("a color that is already readable stays as the palette defines it", () => {
  assert.equal(readableTone("#45e6c2", ["#101d24", "#14252d"], "dark"), "#45e6c2");
  assert.equal(readableTone("#9a6700", ["#ffffff"], "light"), "#9a6700");
});

test("a pale color gets darker on a light theme and a dull one lighter on a dark theme", () => {
  assert.ok(
    contrastRatio(readableTone("#df8e1d", ["#eff1f5"], "light"), "#ffffff") > contrastRatio("#df8e1d", "#ffffff"),
  );
  assert.ok(
    contrastRatio(readableTone("#bf616a", ["#2e3440"], "dark"), "#000000") > contrastRatio("#bf616a", "#000000"),
  );
});

test("colors mix by share like color-mix in srgb", () => {
  assert.equal(mixColors("#ffffff", "#000000", 0.5), "#808080");
  assert.equal(mixColors("#45e6c2", "#101d24", 1), "#45e6c2");
});
