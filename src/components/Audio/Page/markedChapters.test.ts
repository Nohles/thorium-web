import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { markedChapters } from "./markedChapters";

function marks(paths: string[], href: string) {
  const tracks = paths.map(path => ({ href: path, duration: 60 }));
  const offsets = paths.map((_, index) => index * 60);
  const chapters = offsets.map(start => ({ start }));
  const bookmark = { href, seconds: 5 };
  const single = markedChapters({ tracks, offsets }, chapters, [bookmark]);
  const indexed = markedChapters({ tracks, offsets }, chapters, Array(10).fill(bookmark));
  assert.deepEqual(indexed, single);
  return [...single];
}

describe("markedChapters", () => {
  test("keeps reading order across exact and suffix matches in either direction", () => {
    const relative = "disc/one.mp3";
    const absolute = "https://reader.test/book/disc/one.mp3";
    assert.deepEqual(marks([relative, absolute], absolute), [0]);
    assert.deepEqual(marks([absolute, relative], relative), [0]);
    assert.deepEqual(marks(["other/one.mp3", "disc/one.mp3", "disc/one.mp3"], absolute), [1]);
    assert.deepEqual(marks(["other/one.mp3", "anotherdisc/one.mp3"], relative), []);
  });

  test("normalizes escapes, queries and fragments before comparing paths", () => {
    assert.deepEqual(marks(["a/Caf%C3%A9%201.mp3?x=1#t=2"], "/a/Café 1.mp3#t=9"), [0]);
    assert.deepEqual(marks(["a/b.mp3", "a%2Fb.mp3"], "a%2Fb.mp3?token=1"), [1]);
    assert.deepEqual(marks(["bad%ZZ.mp3"], "/bad%ZZ.mp3"), [0]);
  });

  test("applies track offsets and bookmark seconds, marking each chapter once", () => {
    const book = { tracks: [{ href: "one", duration: 60 }, { href: "two", duration: 60 }], offsets: [0, 60] };
    const chapters = [0, 60, 80].map(start => ({ start }));
    const bookmarks = [0, 1, 2, 3, 19.5, 30].map(seconds => ({ href: "two", seconds }));
    assert.deepEqual([...markedChapters(book, chapters, bookmarks)], [1, 2]);
    assert.equal(markedChapters(null, chapters, bookmarks).size, 0);
    assert.equal(markedChapters(book, chapters, undefined).size, 0);
    assert.equal(markedChapters(book, chapters, []).size, 0);
  });
});
