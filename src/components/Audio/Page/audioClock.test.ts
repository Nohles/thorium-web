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

  test("switches tracks at the same book position and keeps timed chapters and first href matches", () => {
    const { state, media } = navigator();
    const links = [
      { href: "a", duration: 10 },
      { href: "b#t=0", duration: 20 },
      { href: "b#t=5", duration: 30 },
    ];
    const items = links.map(link => ({
      references: [link.href],
      children: [{ title: "Middle", references: [link.href.split("#")[0] + "#t=5"] }],
    }));
    const timeline = { items, linkFor: (item: typeof items[number]) => links[items.indexOf(item)] };
    const store = createAudioClock({ ...media, timeline: () => timeline });
    let calls = 0;
    const unsubscribe = store.subscribe(() => { calls++; });
    Object.assign(state, { href: "a", duration: 10, time: 10 });
    store.tick();
    const first = store.get();
    Object.assign(state, { href: "b#t=1", duration: 20, time: 0 });
    store.tick();
    const next = store.get();
    assert.equal(next.position, first.position);
    assert.equal(next.book?.trackIndex, 1);
    assert.equal(next.book?.position, 10);
    assert.equal(first.book?.trackIndex, 0);
    assert.equal(next.chapters, first.chapters);
    assert.equal(next.book?.offsets, first.book?.offsets);
    store.tick();
    assert.equal(calls, 2);
    unsubscribe();
    Object.assign(state, { href: "a", duration: NaN, time: 6 });
    store.tick();
    assert.equal(store.get().chapters, first.chapters);
    assert.equal(store.get().chapterIndex, 1);
    assert.equal(calls, 2);
  });

  test("uses measured lengths only on the playing track and rebuilds for replaced timelines and items", () => {
    const { state, media } = navigator();
    const links = [{ href: "a", duration: 10 }, { href: "b", duration: 20 }];
    const items = links.map(link => ({ references: [link.href], title: link.href }));
    let timeline = { items, linkFor: (item: typeof items[number]) => links.find(link => link.href === item.references[0]) };
    const store = createAudioClock({ ...media, timeline: () => timeline });
    const play = (href: string, duration: number) => {
      Object.assign(state, { href, duration });
      store.tick();
      return store.get();
    };
    assert.equal(play("b", 20).total, 30);
    assert.equal(play("a", 11).total, 31);
    assert.equal(play("b", 20).position, 10);
    assert.equal(play("b", 21).total, 31);
    assert.equal(play("a", 0).total, 30);
    links[1].duration = 22;
    assert.equal(play("b", 0).total, 32);
    timeline.items = items.map(item => ({ ...item, title: "New" }));
    assert.equal(play("a", 10).chapters[0].title, "New");
    const previous = store.get();
    timeline = { ...timeline };
    assert.notEqual(play("b", 22).chapters, previous.chapters);
    assert.equal(play("unknown", 9).book, null);
  });

  test("falls back to the current track when leaving a track with no declared duration", () => {
    const { state, media } = navigator();
    const items = [{ references: ["a"] }, { references: ["b"] }];
    const timeline = {
      items,
      linkFor: (item: typeof items[number]) => item === items[0] ? { href: "a" } : { href: "b", duration: 20 },
    };
    const store = createAudioClock({ ...media, timeline: () => timeline });
    Object.assign(state, { href: "a", duration: 10 });
    store.tick();
    assert.equal(store.get().total, 30);
    Object.assign(state, { href: "b", duration: 20 });
    store.tick();
    assert.equal(store.get().book, null);
    assert.equal(store.get().total, 20);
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
