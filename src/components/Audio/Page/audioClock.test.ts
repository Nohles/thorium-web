import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { chapterRows, createAudioClock, formatClock } from "./audioClock";

const navigator = () => {
  const state = { href: "book.m4b", time: 0, duration: 600, timelineCalls: 0 };
  const timeline = {
    items: [{
      title: "Book",
      references: ["book.m4b"],
      children: [
        { title: "One", references: ["book.m4b#t=0"] },
        { title: "Two", references: ["book.m4b#t=200"] },
      ],
    }],
    linkFor: (_item: any) => { state.timelineCalls++; return { href: "book.m4b", duration: 600 }; },
  };
  return {
    state,
    media: {
      currentTime: () => state.time,
      duration: () => state.duration,
      seek: () => {},
      go: () => {},
      currentLocator: () => ({ href: state.href }),
      timeline: () => timeline,
    },
  };
};

describe("audio clock", () => {
  test("follows the time and chapter without rebuilding the chapter list", () => {
    const { state, media } = navigator();
    const store = createAudioClock(media);
    let calls = 0;
    store.subscribe(() => { calls++; });
    store.tick();
    const { chapters } = store.get();
    const built = state.timelineCalls;
    state.time = 250;
    store.tick();
    assert.equal(store.get().chapterIndex, 1);
    assert.equal(store.get().position, 250);
    assert.equal(store.get().chapters, chapters);
    assert.equal(state.timelineCalls, built);
    store.tick();
    assert.equal(calls, 2, "an unmoved clock tells nobody");
  });

  test("numbers titles only when they do not carry their own", () => {
    const part = (n: number) => `Part ${ n }`;
    const rows = (titles: (string | undefined)[]) =>
      chapterRows(titles.map((title, i) => ({ title, start: i * 10 })), titles.length * 10, part);
    assert.deepEqual(rows(["Marley's Ghost", "The First Spirit"]).map(r => [r.number, r.title]), [[1, "Marley's Ghost"], [2, "The First Spirit"]]);
    assert.deepEqual(rows(["Prologue", "Chapter 1", "Chapter 2"]).map(r => r.number), [undefined, undefined, undefined]);
    assert.deepEqual(rows(["Book", "Book", "Book"]).map(r => [r.number, r.title]), [[undefined, "Part 1"], [undefined, "Part 2"], [undefined, "Part 3"]]);
    assert.deepEqual(rows(["Alpha", undefined]).map(r => r.title), ["Alpha", "Part 2"]);
    assert.equal(rows(["a", "b"])[1].duration, 10);
  });

  test("formats times", () => {
    assert.equal(formatClock(65.9), "1:05");
    assert.equal(formatClock(3723), "1:02:03");
    assert.equal(formatClock(NaN), "0:00");
  });
});
