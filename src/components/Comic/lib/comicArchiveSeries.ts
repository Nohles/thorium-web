import { Link, Locator, Manifest, Publication } from "@readium/shared";

import type { ComicChapterSegment } from "./comicChapters";
import { defaultComicLabels, type ComicLabels } from "./comicLabels";

export const COMIC_ARCHIVE_MEDIA_TYPES = new Set([
  "application/vnd.comicbook+zip",
  "application/vnd.comicbook-rar",
  "application/x-cbz",
  "application/x-cbr",
]);

export type ComicArchiveChapter = {
  index: number;
  href: string;
  title: string;
  type?: string;
  manifestUrl?: string;
};

export type ComicArchivePageIdentity = {
  chapterIndex: number;
  chapterHref: string;
  pageIndexInChapter: number;
  pageHref: string;
};

export type ComicArchivePosition = ComicArchivePageIdentity & {
  href?: string;
  locator?: Locator;
  archiveLocator?: Locator;
  directoryLocator?: Locator;
  fileLocator?: Locator;
};

export type ComicPositionListDocument = {
  total?: number;
  positions?: unknown[];
  currentChapter?: unknown;
};

export const buildSeriesSegments = (
  chapters: ComicArchiveChapter[],
  pages: { index: number; archive?: Pick<ComicArchivePageIdentity, "chapterIndex"> }[]
): ComicChapterSegment[] => {
  const ranges = new Map<number, { startIndex: number; endIndex: number }>();
  // Use encounter order, even when page indices are nonsequential.
  pages.forEach(({ index, archive }) => {
    // Map keys match NaN to itself, unlike the original strict index comparison.
    if (!archive || Number.isNaN(archive.chapterIndex)) return;
    const range = ranges.get(archive.chapterIndex);
    if (range) range.endIndex = index;
    else ranges.set(archive.chapterIndex, { startIndex: index, endIndex: index });
  });

  const segments: ComicChapterSegment[] = [];
  for (const chapter of chapters) {
    const range = ranges.get(chapter.index);
    if (range) segments.push({ title: chapter.title, ...range });
  }
  return segments;
};

const walkLinks = (links: Link[] | undefined, callback: (link: Link) => void) => {
  for (const link of links ?? []) {
    callback(link);
    walkLinks(link.children?.items, callback);
  }
};

export const isComicArchiveType = (type?: string): boolean => {
  if (!type) return false;
  return COMIC_ARCHIVE_MEDIA_TYPES.has(type.toLowerCase());
};

export const isComicArchiveSeriesManifest = (manifest: Manifest): boolean => {
  const items = manifest.readingOrder?.items ?? [];
  return items.length > 0 && items.every((item) => !item.templated && isComicArchiveType(item.type));
};

const stripHashAndQuery = (href: string): string => {
  const [base] = href.split("#");
  const [path] = base.split("?");
  return path;
};

// Path tokens are base64url of UTF-8 bytes; atob/btoa only handle Latin-1 strings.
const decodeBase64Url = (value: string): string => {
  if (typeof atob === "function") {
    const padded = value.padEnd(Math.ceil(value.length / 4) * 4, "=");
    const binary = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
    return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
  }
  return Buffer.from(value, "base64url").toString("utf8");
};

const encodeBase64Url = (value: string): string => {
  if (typeof btoa === "function") {
    const binary = Array.from(new TextEncoder().encode(value), (byte) => String.fromCharCode(byte)).join("");
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  return Buffer.from(value, "utf8").toString("base64url");
};

const decodeHrefPath = (href: string): string => {
  try {
    return decodeURIComponent(stripHashAndQuery(href));
  } catch {
    return stripHashAndQuery(href);
  }
};

export const deriveCliChildManifestUrl = (parentManifestUrl: string, chapterName: string): string | null => {
  let url: URL;
  try {
    url = new URL(parentManifestUrl);
  } catch {
    return null;
  }

  const match = url.pathname.match(/^(.*\/webpub\/)([^/]+)\/manifest\.json$/);
  if (!match) return null;

  const [, prefix, token] = match;
  if (!token) return null;

  try {
    const parentPath = decodeBase64Url(token);
    const childPath = `${parentPath.replace(/\/+$/, "")}/${chapterName.replace(/^\/+/, "")}`;
    const child = new URL(url.href);
    child.pathname = `${prefix}${encodeBase64Url(childPath)}/manifest.json`;
    child.search = "";
    child.hash = "";
    return child.href;
  } catch {
    return null;
  }
};

export const buildComicArchiveChapters = (
  manifest: Manifest,
  parentManifestUrl: string,
  labels: ComicLabels = defaultComicLabels
): ComicArchiveChapter[] => {
  const readingOrder = manifest.readingOrder?.items ?? [];
  const readingOrderByHref = new Map(readingOrder.map((link) => [stripHashAndQuery(link.href), link]));
  const chapters: ComicArchiveChapter[] = [];

  walkLinks(manifest.toc?.items, (toc) => {
    const chapterName = decodeHrefPath(toc.href).replace(/^\/+/, "");
    if (!chapterName) return;

    const readingOrderLink = readingOrderByHref.get(stripHashAndQuery(toc.href));
    chapters.push({
      index: chapters.length,
      href: toc.href,
      title: toc.title || readingOrderLink?.title || chapterName.replace(/\.[^.]+$/, "") || labels.chapter(chapters.length + 1),
      type: readingOrderLink?.type || toc.type,
      manifestUrl: deriveCliChildManifestUrl(parentManifestUrl, chapterName) ?? undefined,
    });
  });

  if (chapters.length > 0) return chapters;

  return readingOrder
    .filter((link) => !link.templated && isComicArchiveType(link.type))
    .map((link, index) => {
      const chapterName = decodeHrefPath(link.href).replace(/^\/+/, "");
      const title = link.title || chapterName.replace(/\.[^.]+$/, "") || labels.chapter(index + 1);
      return {
        index,
        href: link.href,
        title,
        type: link.type,
        manifestUrl: deriveCliChildManifestUrl(parentManifestUrl, chapterName) ?? undefined,
      };
    });
};

export const resolveChapterResourceHref = (chapterManifestUrl: string, href: string): string => {
  try {
    return new URL(href, chapterManifestUrl).href;
  } catch {
    return href;
  }
};

export const readManifestFromUrl = async (manifestUrl: string): Promise<Manifest> => {
  const response = await fetch(manifestUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch chapter manifest (${response.status}).`);
  }
  const data = await response.json();
  const manifest = Manifest.deserialize(data);
  if (!manifest) {
    throw new Error("Failed to parse chapter manifest.");
  }
  manifest.setSelfLink(manifestUrl);
  return manifest;
};

export const readComicPositionListDocument = async (
  publication: Publication
): Promise<ComicPositionListDocument | null> => {
  const positionsLink = publication.manifest.links?.items?.find(
    (link) => link.type === "application/vnd.readium.position-list+json"
  );
  if (!positionsLink) return null;

  const data = await publication.get(positionsLink).readAsJSON();
  return data && typeof data === "object" ? (data as ComicPositionListDocument) : null;
};

export const makeComicArchivePosition = (
  identity: ComicArchivePageIdentity,
  href: string,
  locators?: Pick<ComicArchivePosition, "archiveLocator" | "directoryLocator" | "fileLocator" | "locator">
): ComicArchivePosition => ({
  ...identity,
  href,
  ...locators,
});

export const isComicArchivePosition = (value: unknown): value is ComicArchivePosition =>
  !!value &&
  typeof value === "object" &&
  typeof (value as ComicArchivePosition).chapterIndex === "number" &&
  typeof (value as ComicArchivePosition).chapterHref === "string" &&
  typeof (value as ComicArchivePosition).pageIndexInChapter === "number" &&
  typeof (value as ComicArchivePosition).pageHref === "string";

export const makeChapterTocLink = (chapter: ComicArchiveChapter): Link =>
  new Link({
    href: chapter.href,
    type: chapter.type,
    title: chapter.title,
  });
