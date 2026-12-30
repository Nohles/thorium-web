import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { buildSeriesSegments, deriveCliChildManifestUrl } from "./comicArchiveSeries";

const parent =
  "https://reader.test/readium/s/webpub/QXN1cmEgU2NhbnMgKEVOKS9DaHJvbmljbGVzIG9mIHRoZSBMYXp5IFNvdmVyZWlnbg/manifest.json";

describe("deriveCliChildManifestUrl", () => {
  test("encodes chapter names outside Latin-1 as UTF-8", () => {
    assert.equal(
      deriveCliChildManifestUrl(parent, "Chapter 70 - “New Waves Overtake the Old.cbz"),
      "https://reader.test/readium/s/webpub/QXN1cmEgU2NhbnMgKEVOKS9DaHJvbmljbGVzIG9mIHRoZSBMYXp5IFNvdmVyZWlnbi9DaGFwdGVyIDcwIC0g4oCcTmV3IFdhdmVzIE92ZXJ0YWtlIHRoZSBPbGQuY2J6/manifest.json"
    );
  });

  test("round-trips a non-ASCII parent folder", () => {
    const token = Buffer.from("漫画/シリーズ", "utf8").toString("base64url");
    const child = deriveCliChildManifestUrl(`https://reader.test/webpub/${token}/manifest.json`, "第1話.cbz");
    const childToken = child?.match(/\/webpub\/([^/]+)\/manifest\.json$/)?.[1];
    assert.equal(Buffer.from(childToken!, "base64url").toString("utf8"), "漫画/シリーズ/第1話.cbz");
  });
});

describe("buildSeriesSegments", () => {
  const chapter = (index: number, title: string) => ({ index, title, href: title });
  const page = (index: number, chapterIndex: number) => ({ index, archive: { chapterIndex } });

  test("keeps manifest order and repeated chapters, skipping unloaded chapters and unrelated pages", () => {
    const chapters = [chapter(9, "Nine"), chapter(3, "Missing"), chapter(0, "Zero"), chapter(9, "Again")];
    const pages = [page(40, 0), { index: 1 }, page(15, 9), page(20, 7), page(80, 0), page(5, 0)];
    assert.deepEqual(buildSeriesSegments(chapters, pages), [
      { title: "Nine", startIndex: 15, endIndex: 15 },
      { title: "Zero", startIndex: 40, endIndex: 5 },
      { title: "Again", startIndex: 15, endIndex: 15 },
    ]);
  });

  test("ignores invalid chapter indices even when both are NaN", () => {
    assert.deepEqual(buildSeriesSegments([chapter(NaN, "Invalid")], [page(0, NaN)]), []);
  });

  test("uses the last occurrence of a repeated page across sparse slots", () => {
    const pages = [page(7, 4), page(19, 4)];
    pages[5] = page(7, 4);
    assert.deepEqual(buildSeriesSegments([chapter(4, "Four")], pages), [
      { title: "Four", startIndex: 7, endIndex: 7 },
    ]);
  });
});
