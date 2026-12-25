import type { ThemeTokens } from "@/preferences/hooks/useTheming";
import { DECORATION_TOKEN_DEFAULTS } from "@/preferences/models";

/** The colors a host theme brings; everything else is worked out from them. */
export interface AudioPageColors {
  background: string;
  text: string;
  /** Played part of the bar and selected items. Defaults to gold. */
  accent?: string;
}

export interface AudioPagePalette {
  scheme: "light" | "dark";
  /** The reader theme the rest of the app's chrome (dialogs, tooltips) wears. */
  tokens: ThemeTokens;
  /** Custom properties for the page and its popovers. */
  vars: Record<`--${ string }`, string>;
}

/** The look behind a cover: always dark, whatever the artwork. */
export const COVER_COLORS: AudioPageColors = { background: "#14110f", text: "#efe7da" };

const GOLD_ON_DARK = "#d4b56a";
const GOLD_ON_LIGHT = "#80520a";

type Rgb = [number, number, number];

const parseHex = (color: string): Rgb | null => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return null;
  const full = hex.length === 3 ? hex.replace(/./g, "$&$&") : hex;
  return [0, 2, 4].map(at => parseInt(full.slice(at, at + 2), 16)) as Rgb;
};

const toHex = (rgb: Rgb) =>
  `#${ rgb.map(value => Math.round(value).toString(16).padStart(2, "0")).join("") }`;

const mix = (from: Rgb, to: Rgb, amount: number): Rgb =>
  from.map((value, index) => value + (to[index] - value) * amount) as Rgb;

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map(value => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: Rgb, b: Rgb) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

/** Moves a color toward the ink until it reads as small text on every surface. */
const readable = (color: Rgb, ink: Rgb, surfaces: Rgb[]): Rgb => {
  for (let amount = 0; amount < 1; amount += 0.1) {
    const candidate = mix(color, ink, amount);
    if (surfaces.every(surface => contrast(candidate, surface) >= 4.5)) return candidate;
  }
  return ink;
};

const alpha = (rgb: Rgb, value: number) => `rgba(${ rgb.join(", ") }, ${ value })`;

/** A deep, quiet shade of the cover's own color for menus over the cover theme. */
const coverShade = (cover: Rgb): Rgb => {
  const max = Math.max(...cover);
  const min = Math.min(...cover);
  const lightness = (max + min) / 510;
  const saturation = max === min ? 0 : (max - min) / 255 / (1 - Math.abs(2 * lightness - 1));
  // Scale the hue to a fixed low lightness and at most 28% saturation.
  const target = 0.135;
  const chroma = Math.min(saturation, 0.28) * 2 * target;
  const base = (target - chroma / 2) * 255;
  return cover.map(value => max === min ? target * 255 : base + ((value - min) / (max - min)) * chroma * 255) as Rgb;
};

export const audioPagePalette = (colors: AudioPageColors, coverColor?: string): AudioPagePalette => {
  const background = parseHex(colors.background) ?? parseHex(COVER_COLORS.background)!;
  const text = parseHex(colors.text) ?? parseHex(luminance(background) > 0.179 ? "#121212" : "#fefefe")!;
  const dark = luminance(background) < luminance(text);
  const cover = coverColor ? parseHex(coverColor) : null;
  const surface = cover ? coverShade(cover) : mix(background, text, dark ? 0.08 : 0.03);
  const surfaces = [background, surface];
  const accent = readable(parseHex(colors.accent ?? "") ?? parseHex(dark ? GOLD_ON_DARK : GOLD_ON_LIGHT)!, text, surfaces);
  const muted = readable(mix(text, background, dark ? 0.32 : 0.36), text, surfaces);
  const hex = {
    background: toHex(background),
    text: toHex(text),
    accent: toHex(accent),
    muted: toHex(muted),
    hover: toHex(mix(background, text, 0.08)),
  };

  return {
    scheme: dark ? "dark" : "light",
    tokens: {
      background: hex.background,
      text: hex.text,
      link: hex.accent,
      visited: hex.accent,
      subdue: hex.muted,
      disable: hex.muted,
      hover: hex.hover,
      onHover: hex.text,
      select: toHex(mix(background, accent, 0.28)),
      onSelect: hex.text,
      focus: hex.accent,
      elevate: "0px 0px 2px #808080",
      immerse: "0.6",
      highlight: DECORATION_TOKEN_DEFAULTS.highlight,
      dictionary: DECORATION_TOKEN_DEFAULTS.dictionary,
    } as ThemeTokens,
    vars: {
      "--ap-bg": hex.background,
      "--ap-fg": hex.text,
      "--ap-muted": hex.muted,
      "--ap-accent": hex.accent,
      "--ap-surface": toHex(surface),
      "--ap-line": alpha(text, 0.14),
      "--ap-line-strong": alpha(text, 0.28),
      "--ap-hover": alpha(text, 0.08),
      "--ap-track": alpha(text, 0.2),
      "--ap-shadow": dark ? "0 14px 30px -10px rgba(0, 0, 0, 0.6)" : "0 14px 30px -12px rgba(60, 40, 10, 0.35)",
    },
  };
};
