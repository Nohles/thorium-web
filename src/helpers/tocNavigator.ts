import { TocItem } from "./buildTocTree";

/**
 * Pure helpers behind the Contents panel: chapter numbers read from titles,
 * number-aware search, and a sort that keeps nested entries under their parents.
 */

export type TocSortOrder = "asc" | "desc";
export type TocViewMode = "list" | "grid";

export interface TocViewPreferences {
  sort: TocSortOrder;
  view: TocViewMode;
}

export const DEFAULT_TOC_VIEW_PREFERENCES: TocViewPreferences = { sort: "asc", view: "list" };

const KEYWORD_NUMBER = /(?:^|[^\p{L}])(?:chapter|chap|ch|episode|ep|part)\.?\s*#?\s*(\d+)/iu;
const LEADING_NUMBER = /^\s*#?(\d+)(?!\d)/u;
const CJK_NUMBER = /第\s*(\d+)\s*[章话話回]/u;
const RANGE_QUERY = /^(\d+)\s*(?:-|–|—|to|\.\.)\s*(\d+)$/i;

/** The chapter number a title names ("Chapter 93", "Ch. 93", "93 - Ashes"), if any. */
export const chapterNumberFromTitle = (title: string | null | undefined): number | null => {
  if (!title) return null;
  const match = KEYWORD_NUMBER.exec(title) ?? CJK_NUMBER.exec(title) ?? LEADING_NUMBER.exec(title);
  if (!match?.[1]) return null;
  const value = Number.parseInt(match[1], 10);
  return Number.isFinite(value) ? value : null;
};

/** Short label for a grid tile: the chapter number, else the title's first letters. */
export const tocTileLabel = (title: string | null | undefined, index: number): string => {
  const number = chapterNumberFromTitle(title);
  if (number != null) return String(number);
  const letters = (title ?? "").trim().replace(/^[^\p{L}\p{N}]+/u, "");
  return letters ? Array.from(letters).slice(0, 3).join("") : String(index + 1);
};

const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Strips "chapter"/"ch." so "ch 93" searches like "93". */
export const normalizeTocQuery = (query: string): string =>
  query.trim().replace(/^(?:chapter|chap|ch)\.?\s*/i, "").trim();

export const isTocRangeQuery = (query: string): boolean => RANGE_QUERY.test(normalizeTocQuery(query));

/** Every entry in reading order, nested entries after their parent. */
export const flattenTocTree = (items: TocItem[]): TocItem[] => {
  const out: TocItem[] = [];
  const walk = (list: TocItem[]) => {
    for (const item of list) {
      out.push(item);
      if (item.children) walk(item.children);
    }
  };
  walk(items);
  return out;
};

/**
 * Entries that match the query, best first, without children. A number ranks
 * the exact chapter, then numbers starting with it, then numbers containing it,
 * then other titles mentioning it. "90-100" returns that range in the given
 * order. Text matches titles, ignoring case and accents.
 */
export const searchTocTree = (items: TocItem[], query: string, sort: TocSortOrder = "asc"): TocItem[] => {
  const q = normalizeTocQuery(query);
  const flat = flattenTocTree(items).map(item => ({ ...item, children: undefined }));
  if (!q) return flat;

  const range = RANGE_QUERY.exec(q);
  if (range) {
    let low = Number.parseInt(range[1], 10);
    let high = Number.parseInt(range[2], 10);
    if (low > high) [low, high] = [high, low];
    const found = flat.filter(item => {
      const number = chapterNumberFromTitle(item.title);
      return number != null && number >= low && number <= high;
    });
    return sort === "desc" ? found.reverse() : found;
  }

  if (/^\d+$/.test(q)) {
    const wanted = Number.parseInt(q, 10);
    const exact: TocItem[] = [];
    const prefix: TocItem[] = [];
    const contains: TocItem[] = [];
    const mentions: TocItem[] = [];
    for (const item of flat) {
      const number = chapterNumberFromTitle(item.title);
      const digits = number == null ? null : String(number);
      if (number === wanted) exact.push(item);
      else if (digits?.startsWith(q)) prefix.push(item);
      else if (digits?.includes(q)) contains.push(item);
      else if ((item.title ?? "").includes(q)) mentions.push(item);
    }
    return [...exact, ...prefix, ...contains, ...mentions];
  }

  const needle = fold(q);
  return flat.filter(item => fold(item.title ?? "").includes(needle));
};

/** Where to highlight the query inside a title, or null. */
export const tocMatchRange = (title: string, query: string): { start: number; end: number } | null => {
  const q = normalizeTocQuery(query);
  if (!q || RANGE_QUERY.test(q)) return null;
  if (/^\d+$/.test(q)) {
    const number = chapterNumberFromTitle(title);
    // Prefer the digits of the chapter number itself over other numbers in the title.
    const pattern = new RegExp(`(?<!\\d)\\d*${ q }\\d*(?!\\d)`, "g");
    for (const match of title.matchAll(pattern)) {
      if (number == null || Number.parseInt(match[0], 10) === number) {
        const offset = match[0].indexOf(q);
        const start = (match.index ?? 0) + offset;
        return { start, end: start + q.length };
      }
    }
    const start = title.indexOf(q);
    return start < 0 ? null : { start, end: start + q.length };
  }
  // Folding keeps lengths for Latin text; titles where it doesn't simply skip the highlight.
  const folded = fold(title);
  if (folded.length !== title.length) return null;
  const start = folded.indexOf(fold(q));
  return start < 0 ? null : { start, end: start + q.length };
};

/** Descending reverses siblings at every level, so a part's chapters stay under it. */
export const sortTocTree = (items: TocItem[], sort: TocSortOrder): TocItem[] => {
  if (sort === "asc") return items;
  return items
    .slice()
    .reverse()
    .map(item => (item.children ? { ...item, children: sortTocTree(item.children, sort) } : item));
};

export interface TocGridSection {
  key: string;
  title: string;
  items: TocItem[];
}

/**
 * Grid sections: a nested table of contents uses its headings; a flat one is
 * cut into runs of `chunk` entries labelled by their chapter numbers.
 */
export const tocGridSections = (sortedTree: TocItem[], chunk = 100): TocGridSection[] => {
  const nested = sortedTree.some(item => item.children?.length);
  if (nested) {
    const sections: TocGridSection[] = [];
    let loose: TocGridSection | null = null;
    const walk = (list: TocItem[]) => {
      for (const item of list) {
        if (item.children?.length) {
          const leaves: TocItem[] = [];
          const section: TocGridSection = { key: item.id, title: item.title, items: leaves };
          sections.push(section);
          loose = null;
          // Deeper headings become their own sections after this one.
          const rest: TocItem[] = [];
          for (const child of item.children) {
            if (child.children?.length) rest.push(child);
            else leaves.push(child);
          }
          walk(rest);
        } else {
          if (!loose) {
            loose = { key: `${ item.id }-loose`, title: "", items: [] };
            sections.push(loose);
          }
          loose.items.push(item);
        }
      }
    };
    walk(sortedTree);
    return sections.filter(section => section.items.length > 0);
  }

  const label = (item: TocItem, fallback: number) =>
    chapterNumberFromTitle(item.title)?.toLocaleString("en-US") ?? String(fallback);
  const sections: TocGridSection[] = [];
  for (let start = 0; start < sortedTree.length; start += chunk) {
    const items = sortedTree.slice(start, start + chunk);
    const first = items[0];
    const last = items[items.length - 1];
    sections.push({
      key: first.id,
      title: items.length === 1
        ? label(first, start + 1)
        : `${ label(first, start + 1) }–${ label(last, start + items.length) }`,
      items
    });
  }
  return sections;
};
