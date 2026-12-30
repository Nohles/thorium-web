import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Link, Manifest, Publication } from "@readium/shared";

import { buildComicTocTree } from "../buildComicTimeline";
import type { ComicPage } from "../hooks/useComicReaderController";
import { buildComicChapterSegments } from "./comicChapters";
import type { ComicLabels } from "./comicLabels";

const labels: ComicLabels = {
  page: (number) => `Seite ${number}`,
  chapter: (number) => `Kapitel ${number}`,
  chapterPage: (chapter, number) => `${chapter} – Seite ${number}`,
};

type TocEntry = { href: string; title?: string; templated?: boolean; children?: TocEntry[] };

const makePublication = (toc: TocEntry[]) =>
  new Publication({
    manifest: Manifest.deserialize({
      metadata: { title: "Comic" },
      readingOrder: ["1.jpg", "2.jpg", "3.jpg", "4.jpg"].map((href) => ({ href, type: "image/jpeg" })),
      toc,
    })!,
  });

const makePages = (publication: Publication): ComicPage[] =>
  publication.readingOrder.items.map((link, index) => ({
    index,
    link,
    href: link.href,
    title: link.title || labels.page(index + 1),
  }));

describe("buildComicChapterSegments", () => {
  test("keeps the first matching page and first nonblank title for each normalized path", () => {
    const publication = makePublication([
      { href: "4.jpg#end", title: "Finale" },
      { href: "2.jpg?quality=90", title: " " },
      { href: "2.jpg#anchor", title: " Middle " },
      { href: "2.jpg", title: "Ignored" },
    ]);
    const pages = makePages(publication);
    pages[1] = { ...pages[1], href: "2.jpg?size=small#page" };
    pages[2] = { ...pages[2], href: "2.jpg" };

    assert.deepEqual(buildComicChapterSegments(publication, pages, labels), [
      { title: "Comic", startIndex: 0, endIndex: 0 },
      { title: "Middle", startIndex: 1, endIndex: 2 },
      { title: "Finale", startIndex: 3, endIndex: 3 },
    ]);
  });

  test("matches nested entries after missing and templated links", () => {
    const publication = makePublication([
      { href: "missing.jpg", title: "Missing" },
      { href: "2.jpg", templated: true, children: [{ href: "3.jpg", title: "Nested" }] },
    ]);

    assert.deepEqual(buildComicChapterSegments(publication, makePages(publication), labels), [
      { title: "Comic", startIndex: 0, endIndex: 1 },
      { title: "Nested", startIndex: 2, endIndex: 3 },
    ]);
  });

  test("uses the localized fallback for untitled chapters", () => {
    const publication = makePublication([
      { href: "1.jpg", title: "Prologue" },
      { href: "3.jpg" },
    ]);
    const segments = buildComicChapterSegments(publication, makePages(publication), labels);
    assert.deepEqual(segments.map((segment) => segment.title), ["Prologue", "Kapitel 2"]);
  });
});

describe("buildComicTocTree", () => {
  test("titles untitled pages with their page label", () => {
    const publication = makePublication([]);
    const tree = buildComicTocTree(publication, makePages(publication));
    assert.deepEqual(tree.map((item) => item.title), ["Seite 1", "Seite 2", "Seite 3", "Seite 4"]);
  });

  test("keeps titles the manifest provides", () => {
    const publication = makePublication([]);
    const pages = makePages(publication);
    pages[0] = { ...pages[0], link: new Link({ href: "1.jpg", type: "image/jpeg", title: "Cover" }) };
    assert.equal(buildComicTocTree(publication, pages)[0].title, "Cover");
  });
});
