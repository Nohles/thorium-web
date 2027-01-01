import assert from "node:assert/strict";
import { test } from "node:test";
import { Manifest, Publication } from "@readium/shared";
import { withAudioAlternate } from "./withAudioAlternate";

test("recovery changes only playback selection and preserves chapter and bookmark targets", () => {
  const manifest = Manifest.deserialize({
    metadata: { title: "An audiobook" },
    readingOrder: [
      { href: "a.m4b", duration: 180, type: "audio/mp4" },
      { href: "b.m4b", duration: 240, type: "audio/mp4" },
    ],
    toc: [{ href: "a.m4b#t=60", title: "Second" }],
  })!;
  const original = new Publication({ manifest });
  const alternate = { href: "compatible/a.m4a", type: 'audio/mp4; codecs="mp4a.40.2"' };
  const first = withAudioAlternate(original, "a.m4b#t=70", alternate);
  const second = withAudioAlternate(first, "b.m4b", { ...alternate, href: "compatible/b.m4a" });
  assert.equal(original.readingOrder.items[0].type, "audio/mp4");
  assert.equal(original.readingOrder.items[0].alternates, undefined);
  assert.equal(first.readingOrder.items[1], original.readingOrder.items[1]);
  assert.equal(second.toc, original.toc);
  assert.deepEqual(second.readingOrder.items.map(link => link.href), ["a.m4b", "b.m4b"]);
  assert.deepEqual(second.readingOrder.items.map(link => link.duration), [180, 240]);
  assert.deepEqual(second.readingOrder.items.map(link => link.alternates?.items[0].href), ["compatible/a.m4a", "compatible/b.m4a"]);
});
