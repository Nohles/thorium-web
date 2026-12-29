import assert from "node:assert/strict";
import { test } from "node:test";
import { comicVerticalFraction, comicVerticalLocations, preserveComicVerticalAnchor } from "./comicVerticalAnchor";

function fixture(resume?: number) {
  const writes: number[] = [];
  let resize = () => {};
  let scroll = () => {};
  let aligning = false;
  let connected = true;
  const original = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(cb: () => void) { resize = cb; }
    observe() {}
    unobserve() {}
    disconnect() { resize = () => {}; }
  } as unknown as typeof ResizeObserver;
  const box = { width: 1280, viewport: 800, offset: 1951, height: 23700, after: 8 };
  const root = {
    top: resume === undefined ? 12800 : 0,
    get scrollTop() { return this.top; },
    set scrollTop(value: number) { this.top = Math.max(0, Math.min(value, this.scrollHeight - box.viewport)); },
    get clientWidth() { return box.width; },
    get clientHeight() { return box.viewport; },
    get scrollHeight() { return box.offset + box.height + box.after; },
    contains: () => connected,
    getBoundingClientRect: () => ({ top: 0 }),
    addEventListener: (_: string, cb: () => void) => { scroll = cb; },
    removeEventListener: () => { scroll = () => {}; },
  };
  const page = {
    getBoundingClientRect() {
      const top = box.offset - root.scrollTop;
      return { top, height: box.height, bottom: top + box.height };
    },
  };
  const stop = preserveComicVerticalAnchor(
    root as unknown as HTMLDivElement,
    () => connected ? page as HTMLDivElement : undefined,
    () => aligning,
    resume === undefined ? undefined : { page: page as HTMLDivElement, fraction: resume },
    point => writes.push(point.fraction),
  );
  const fraction = () => (root.scrollTop + box.viewport / 2 - box.offset) / box.height;
  return {
    box, root, fraction, writes, resize: () => resize(), scroll: () => scroll(),
    jump: () => { aligning = true; },
    detach: () => { connected = false; },
    close: () => { stop(); globalThis.ResizeObserver = original; },
  };
}

test("a clamped scroll event before resize keeps the same point on a 15,000px strip", () => {
  const f = fixture();
  try {
    const initial = f.fraction();
    Object.assign(f.box, { width: 390, viewport: 844, offset: 582, height: 7013 });
    f.root.scrollTop = f.root.scrollHeight - f.box.viewport;
    f.scroll();
    f.resize();
    assert.ok(Math.abs(f.fraction() - initial) < 0.0001);
    Object.assign(f.box, { width: 1280, viewport: 800, offset: 1951, height: 23700 });
    f.resize();
    assert.ok(Math.abs(f.root.scrollTop - 12800) < 1);
  } finally { f.close(); }
});

test("switching fit after a scroll preserves the latest reading point", () => {
  const f = fixture();
  try {
    f.root.scrollTop += 300;
    f.scroll();
    const initial = f.fraction();
    f.box.height = 15000;
    f.resize();
    assert.ok(Math.abs(f.fraction() - initial) < 0.0001);
  } finally { f.close(); }
});

test("chapter alignment, detached pages and explicit jumps to the top win over resizing", () => {
  for (const action of ["jump", "detach", "top"]) {
    const f = fixture();
    try {
      if (action === "jump") f.jump();
      if (action === "detach") f.detach();
      if (action === "top") { f.root.scrollTop = 0; f.scroll(); }
      const before = f.root.scrollTop;
      f.box.height = 15000;
      f.resize();
      assert.equal(f.root.scrollTop, before);
    } finally { f.close(); }
  }
});

test("the Finished panel records the end even when it pushes the last strip above center", () => {
  const f = fixture();
  try {
    f.box.after = f.box.viewport;
    f.root.scrollTop = f.root.scrollHeight - f.box.viewport - 1_000;
    f.scroll();
    assert.ok(f.writes.at(-1)! < 1);
    f.root.scrollTop = f.root.scrollHeight - f.box.viewport;
    f.scroll();
    assert.equal(f.writes.at(-1), 1);
  } finally { f.close(); }
});

test("stopping partway down the Finished panel records the end of the chapter", () => {
  const f = fixture();
  try {
    f.box.after = f.box.viewport;
    const end = f.root.scrollHeight - f.box.viewport;
    // The last line of the last page is still at the center of the screen.
    f.root.scrollTop = end - f.box.viewport / 2 - 10;
    f.scroll();
    assert.ok(f.writes.at(-1)! < 1);
    // Its panel and "Go back" are now on screen, well short of the very bottom.
    f.root.scrollTop = end - 200;
    f.scroll();
    assert.equal(f.writes.at(-1), 1);
    // Going back up to read again is not the end.
    f.root.scrollTop = end - f.box.viewport;
    f.scroll();
    assert.ok(f.writes.at(-1)! < 1);
  } finally { f.close(); }
});

test("the area above the first page is not the end of anything", () => {
  const f = fixture();
  try {
    f.root.scrollTop = 100;
    f.writes.length = 0;
    f.scroll();
    assert.deepEqual(f.writes, []);
  } finally { f.close(); }
});

test("a short first page returns from a clamped viewport without writing a false start", () => {
  const f = fixture();
  try {
    Object.assign(f.box, { offset: 8, height: 1943 });
    f.root.scrollTop = 740;
    f.resize();
    f.root.scrollTop = 740;
    f.scroll();
    const saved = f.fraction();
    f.writes.length = 0;
    Object.assign(f.box, { width: 390, viewport: 844, height: 575 });
    f.root.scrollTop = 0;
    f.scroll();
    f.resize();
    f.scroll();
    assert.equal(f.root.scrollTop, 0);
    Object.assign(f.box, { width: 1280, viewport: 800, height: 1943 });
    f.resize();
    assert.ok(Math.abs(f.fraction() - saved) < 0.0001);
    assert.deepEqual(f.writes, []);
  } finally { f.close(); }
});

test("scrolling within the same page survives reopening and a different layout", () => {
  const f = fixture();
  let locations;
  try {
    f.root.scrollTop = 18761;
    f.scroll();
    const fraction = f.writes.at(-1)!;
    assert.equal(fraction, f.fraction());
    locations = comicVerticalLocations(1, 2, fraction);
    assert.ok(locations.progression < 0.999);
  } finally { f.close(); }
  const fraction = comicVerticalFraction(locations.fragments)!;
  const opened = fixture(fraction);
  try {
    opened.scroll();
    assert.ok(Math.abs(opened.root.scrollTop - 18761) < 1);
    Object.assign(opened.box, { width: 390, viewport: 844, offset: 582, height: 7013 });
    opened.resize();
    assert.ok(Math.abs(opened.fraction() - fraction) < 0.0001);
    assert.deepEqual(opened.writes, []);
    assert.equal(comicVerticalLocations(1, 2, 1).progression, 1);
    assert.equal(comicVerticalFraction(["comic-y=1.1", "comic-y=NaN"]), undefined);
  } finally { opened.close(); }
});
