import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { getComicActivePageIndex } from "./comicActivePage";

const cell = (top: number, bottom: number, parentElement?: HTMLDivElement, left = 0, right = 100) => ({
  parentElement,
  getBoundingClientRect: () => ({ top, bottom, left, right, height: bottom - top, width: right - left }),
} as unknown as HTMLDivElement);

describe("getComicActivePageIndex", () => {
  const root = cell(0, 100);

  test("reads only the current cell on a hit and remeasures after reflow", () => {
    let reads = 0;
    const first = cell(0, 40, root);
    const second = cell(40, 110, root);
    const refs = new Map([[30, first], [31, second]]);
    const measure = first.getBoundingClientRect;
    first.getBoundingClientRect = () => { reads++; return measure(); };
    assert.equal(getComicActivePageIndex(root, refs, "vertical", 31), 31);
    assert.equal(reads, 0);
    first.getBoundingClientRect = cell(0, 60).getBoundingClientRect;
    second.getBoundingClientRect = cell(60, 130).getBoundingClientRect;
    assert.equal(getComicActivePageIndex(root, refs, "vertical", 31), 30);
  });

  test("shared edges use index order, gaps use nearest center and then insertion order", () => {
    const refs = new Map([[9, cell(50, 100, root)], [8, cell(0, 50, root)]]);
    assert.equal(getComicActivePageIndex(root, refs, "vertical", 9), 8);
    refs.set(9, cell(60, 100, root));
    refs.set(8, cell(0, 40, root));
    assert.equal(getComicActivePageIndex(root, refs, "vertical", 8), 9);
    refs.set(9, cell(60, 150, root));
    assert.equal(getComicActivePageIndex(root, refs, "vertical", 9), 8);
  });

  test("handles jumps, missing and detached refs, and anchor reads without a cursor", () => {
    const refs = new Map([[10, cell(-100, 0, root)], [11, cell(0, 100, root)], [12, cell(100, 200, root)]]);
    for (const cursor of [10, 12, 99, undefined]) {
      assert.equal(getComicActivePageIndex(root, refs, "vertical", cursor), 11);
    }
    refs.set(12, cell(0, 100));
    assert.equal(getComicActivePageIndex(root, refs, "vertical", 12), 11);
    refs.clear();
    assert.equal(getComicActivePageIndex(root, refs, "vertical", 11), 0);
  });

  test("horizontal selection follows physical rectangles even in reverse order", () => {
    const refs = new Map([[2, cell(0, 100, root, 0, 50)], [1, cell(0, 100, root, 50, 100)]]);
    assert.equal(getComicActivePageIndex(root, refs, "horizontal", 2), 1);
    refs.set(2, cell(0, 100, root, 0, 50.25));
    refs.set(1, cell(0, 100, root, 50.25, 100));
    assert.equal(getComicActivePageIndex(root, refs, "horizontal", 1), 2);
  });
});
