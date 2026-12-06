import assert from "node:assert/strict";
import { test } from "node:test";
import { TocItem } from "./buildTocTree";
import {
  chapterNumberFromTitle,
  flattenTocTree,
  searchTocTree,
  sortTocTree,
  tocGridSections,
  tocMatchRange,
  tocTileLabel
} from "./tocNavigator";

const chapters = (count: number): TocItem[] =>
  Array.from({ length: count }, (_, i) => ({ id: `toc-${ i + 1 }`, href: `c${ i + 1 }.html`, title: `Chapter ${ i + 1 }` }));

test("chapterNumberFromTitle reads common chapter titles", () => {
  const cases: [string, number | null][] = [
    ["Chapter 93", 93],
    ["Chapter 1 - Prologue", 1],
    ["Ch. 12: The Gate", 12],
    ["Volume 2 Chapter 7", 7],
    ["93 - Ashes at Dawn", 93],
    ["第45章 归来", 45],
    ["Prologue", null],
    ["The 7 Banners", null]
  ];
  for (const [title, expected] of cases) assert.equal(chapterNumberFromTitle(title), expected, title);
});

test("searchTocTree ranks exact, then starts-with, then contains", () => {
  const toc = chapters(1248);
  const numbers = searchTocTree(toc, "93").map(item => chapterNumberFromTitle(item.title));
  assert.equal(numbers[0], 93);
  assert.deepEqual(numbers.slice(1, 11), [930, 931, 932, 933, 934, 935, 936, 937, 938, 939]);
  assert.deepEqual(numbers.slice(11), [193, 293, 393, 493, 593, 693, 793, 893, 993, 1093, 1193]);
  assert.equal(chapterNumberFromTitle(searchTocTree(toc, "ch 93")[0].title), 93);
});

test("searchTocTree returns ranges in the chosen order and matches title words", () => {
  const toc = chapters(200);
  assert.deepEqual(searchTocTree(toc, "100-95", "desc").map(item => item.title), [
    "Chapter 100", "Chapter 99", "Chapter 98", "Chapter 97", "Chapter 96", "Chapter 95"
  ]);
  const words: TocItem[] = [{ id: "a", href: "a", title: "Café Noir" }, { id: "b", href: "b", title: "Chapter 2" }];
  assert.deepEqual(searchTocTree(words, "cafe").map(item => item.id), ["a"]);
});

test("searchTocTree searches nested entries", () => {
  const toc: TocItem[] = [{ id: "p1", href: "p1", title: "Part 1", children: chapters(3) }];
  assert.deepEqual(searchTocTree(toc, "2").map(item => item.id), ["toc-2"]);
});

test("tocMatchRange highlights the chapter number digits", () => {
  assert.deepEqual(tocMatchRange("Chapter 930", "93"), { start: 8, end: 10 });
  assert.deepEqual(tocMatchRange("Chapter 193 - Year 93", "93"), { start: 9, end: 11 });
  assert.deepEqual(tocMatchRange("The Ballad", "ballad"), { start: 4, end: 10 });
});

test("sortTocTree keeps nested entries under their heading", () => {
  const toc: TocItem[] = [
    { id: "p1", href: "p1", title: "Part 1", children: chapters(2) },
    { id: "p2", href: "p2", title: "Part 2", children: [{ id: "c3", href: "c3", title: "Chapter 3" }] }
  ];
  assert.deepEqual(flattenTocTree(sortTocTree(toc, "desc")).map(item => item.id), ["p2", "c3", "p1", "toc-2", "toc-1"]);
});

test("tocGridSections chunks a flat list and uses headings of a nested one", () => {
  assert.deepEqual(tocGridSections(chapters(250)).map(section => section.title), ["1–100", "101–200", "201–250"]);
  assert.equal(tocGridSections(sortTocTree(chapters(250), "desc"))[0].title, "250–151");
  const nested: TocItem[] = [
    { id: "p1", href: "p1", title: "Part 1", children: chapters(2) },
    { id: "x", href: "x", title: "Afterword" }
  ];
  assert.deepEqual(tocGridSections(nested).map(section => [section.title, section.items.length]), [["Part 1", 2], ["", 1]]);
});

test("tocTileLabel falls back to the title's first letters", () => {
  assert.equal(tocTileLabel("Chapter 612", 5), "612");
  assert.equal(tocTileLabel("Prologue", 0), "Pro");
});
