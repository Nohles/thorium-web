import assert from "node:assert/strict";
import { test } from "node:test";
import { ComicReadingDirection, ComicTapZones } from "@/lib/comicSettingsReducer";
import { resolveTapAction } from "./useComicTapNavigation";

const at = (zones: ComicTapZones, x: number, y: number, direction = ComicReadingDirection.ltr) =>
  resolveTapAction({ x, y, zones, direction });

test("each tap zone layout matches its picture", () => {
  const { edge, kindle, lShape, rightAndLeft, disabled } = ComicTapZones;
  assert.deepEqual([at(ComicTapZones.default, 0.1, 0.5), at(ComicTapZones.default, 0.5, 0.5), at(ComicTapZones.default, 0.9, 0.5)], ["prev", "toggle", "next"]);
  assert.deepEqual([at(edge, 0.25, 0.5), at(edge, 0.9, 0.5)], ["toggle", "next"]);
  assert.deepEqual([at(kindle, 0.9, 0.1), at(kindle, 0.1, 0.5), at(kindle, 0.4, 0.5)], ["toggle", "prev", "next"]);
  assert.deepEqual([at(lShape, 0.9, 0.1), at(lShape, 0.5, 0.5), at(lShape, 0.1, 0.9)], ["prev", "toggle", "next"]);
  assert.deepEqual([at(rightAndLeft, 0.35, 0.5), at(rightAndLeft, 0.5, 0.5), at(rightAndLeft, 0.65, 0.5)], ["prev", "toggle", "next"]);
  assert.equal(at(disabled, 0.1, 0.5), "toggle");
});

test("right to left swaps back and next", () => {
  assert.equal(at(ComicTapZones.kindle, 0.1, 0.5, ComicReadingDirection.rtl), "next");
  assert.equal(at(ComicTapZones.lShape, 0.5, 0.1, ComicReadingDirection.rtl), "next");
});
