import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { audioPagePalette, COVER_COLORS } from "./audioPalette";

const channel = (value: number) => {
  const v = value / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) =>
  [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => sum + weight * channel(parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)), 0);
const contrast = (a: string, b: string) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

const themes = {
  cover: COVER_COLORS,
  light: { background: "#ffffff", text: "#121212" },
  paper: { background: "#faf4e8", text: "#121212" },
  sepia: { background: "#e9ddc8", text: "#000000" },
  dark: { background: "#000000", text: "#fefefe" },
  contrast1: { background: "#000000", text: "#ffff00", accent: "#63caff" },
  contrast2: { background: "#181842", text: "#ffffff", accent: "#adcfff" },
  contrast3: { background: "#c5e7cd", text: "#000000", accent: "#0000ee" },
  faintSaved: { background: "#22302c", text: "#e9e3d3", accent: "#2f4a40" },
};

describe("audioPagePalette", () => {
  for (const [name, colors] of Object.entries(themes)) {
    test(`${ name }: quiet text and the accent stay readable on the page and its menus`, () => {
      const { vars } = audioPagePalette(colors);
      for (const surface of [vars["--ap-bg"], vars["--ap-surface"]]) {
        assert.ok(contrast(vars["--ap-muted"], surface) >= 4.5, `muted on ${ surface }`);
        assert.ok(contrast(vars["--ap-accent"], surface) >= 4.5, `accent on ${ surface }`);
      }
    });
  }

  test("menus over a cover take a dark shade of its color, even for a pale cover", () => {
    for (const cover of ["#cfe4ff", "#b01c1c", "#808080", "#000000", "#ffffff"]) {
      const { vars, scheme } = audioPagePalette(COVER_COLORS, cover);
      assert.equal(scheme, "dark");
      assert.ok(luminance(vars["--ap-surface"]) < 0.03, `${ cover } gives ${ vars["--ap-surface"] }`);
      assert.ok(contrast(vars["--ap-muted"], vars["--ap-surface"]) >= 4.5);
    }
  });

  test("colors that are not hex fall back instead of breaking the page", () => {
    const { vars } = audioPagePalette({ background: "rebeccapurple", text: "nope", accent: "" });
    for (const name of ["--ap-bg", "--ap-fg", "--ap-accent"] as const) assert.match(vars[name], /^#[0-9a-f]{6}$/);
  });
});
