"use client";

import { ComicReadingDirection, ComicTapZones } from "@/lib/comicSettingsReducer";

export const resolveTapAction = (params: {
  x: number;
  y: number;
  zones: ComicTapZones;
  direction: ComicReadingDirection;
}): "prev" | "next" | "toggle" => {
  const { x, y, zones, direction } = params;

  if (zones === ComicTapZones.disabled) return "toggle";

  const sideToAction = (side: "left" | "right") => {
    if (direction === ComicReadingDirection.rtl) {
      return side === "left" ? "next" : "prev";
    }
    return side === "left" ? "prev" : "next";
  };

  // Each layout matches its picture in the settings panel. Every layout but
  // `disabled` keeps a menu area, so the controls can always be brought back.
  switch (zones) {
    case ComicTapZones.edge:
      if (x < 0.2) return sideToAction("left");
      if (x > 0.8) return sideToAction("right");
      return "toggle";
    case ComicTapZones.kindle:
      if (y < 0.23) return "toggle";
      return sideToAction(x < 0.3 ? "left" : "right");
    case ComicTapZones.rightAndLeft:
      if (x < 0.4) return sideToAction("left");
      if (x > 0.6) return sideToAction("right");
      return "toggle";
    case ComicTapZones.lShape:
      if (y < 1 / 3) return sideToAction("left");
      if (y > 2 / 3) return sideToAction("right");
      if (x < 1 / 3) return sideToAction("left");
      if (x > 2 / 3) return sideToAction("right");
      return "toggle";
    case ComicTapZones.default:
    default:
      if (x < 1 / 3) return sideToAction("left");
      if (x > 2 / 3) return sideToAction("right");
      return "toggle";
  }
};
