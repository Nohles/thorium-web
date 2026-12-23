"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Locator, Publication } from "@readium/shared";
import type { ReaderDecorationInput } from "../../Reader/ReaderInteractions";
import { useReaderNavigation } from "../../Reader/ReaderNavigationContext";
import { usePublicationSearch } from "./usePublicationSearch";

/**
 * The mark on the open search match: the yellow of the matched word in the
 * results list. It is opaque, so a mark under it does not muddy the color.
 */
export const SEARCH_MATCH_TINT = "rgba(249, 222, 148, 1)";
const SEARCH_MATCH_ID = "reader-search-match";

type PublicationSearchSession = ReturnType<typeof usePublicationSearch> & {
  isAvailable: boolean;
  /** Position of the opened match in `locators`, or null while none is open. */
  activeIndex: number | null;
  setActiveIndex: (index: number | null) => void;
  /** Whether a match is open, current even before the next render. */
  hasActiveMatch: () => boolean;
  /** The last chosen match could not be opened. */
  matchMissing: boolean;
  setMatchMissing: (missing: boolean) => void;
};

const SessionContext = createContext<PublicationSearchSession | null>(null);
// Separate from the session so the reader re-renders for a new match, not for every search update.
const ActiveMatchContext = createContext<Locator | null>(null);

/**
 * Keeps one search alive for the open publication. The results outlast the
 * search sheet, so a reader can step through matches on the page and come back
 * to the same list.
 */
export function PublicationSearchProvider({
  publication,
  children,
}: Readonly<{ publication: Publication; children: ReactNode }>) {
  const { search: host } = useReaderNavigation();
  const search = usePublicationSearch(publication, host);
  const [activeIndex, setActiveIndexState] = useState<number | null>(null);
  const activeIndexRef = useRef(activeIndex);
  const setActiveIndex = useCallback((index: number | null) => {
    activeIndexRef.current = index;
    setActiveIndexState(index);
  }, []);
  const hasActiveMatch = useCallback(() => activeIndexRef.current !== null, []);
  const [matchMissing, setMatchMissing] = useState(false);
  const resetResults = search.reset;
  const runSearch = search.search;

  const reset = useCallback(() => {
    setActiveIndex(null);
    setMatchMissing(false);
    resetResults();
  }, [resetResults, setActiveIndex]);
  const start = useCallback((query: string) => {
    setActiveIndex(null);
    setMatchMissing(false);
    return runSearch(query);
  }, [runSearch, setActiveIndex]);

  const active = activeIndex === null ? null : search.locators[activeIndex] ?? null;
  const shownRef = useRef(false);
  const hostRef = useRef(host);
  hostRef.current = host;
  useEffect(() => {
    if (active) shownRef.current = true;
    else if (shownRef.current) {
      shownRef.current = false;
      hostRef.current?.clear?.();
    }
  }, [active]);

  // Results belong to one scope (a book, or one comic chapter). Drop them when it changes.
  const scope = host?.scope;
  const scopeRef = useRef(scope);
  useEffect(() => {
    if (scopeRef.current === scope) return;
    scopeRef.current = scope;
    reset();
  }, [reset, scope]);

  const isAvailable = Boolean(host ?? publication?.linkWithRel("search"));
  const session = useMemo(() => ({
    ...search,
    search: start,
    reset,
    isAvailable,
    activeIndex,
    setActiveIndex,
    hasActiveMatch,
    matchMissing,
    setMatchMissing,
  }), [activeIndex, hasActiveMatch, isAvailable, matchMissing, reset, search, setActiveIndex, start]);

  return (
    <SessionContext.Provider value={ session }>
      <ActiveMatchContext.Provider value={ active }>
        { children }
      </ActiveMatchContext.Provider>
    </SessionContext.Provider>
  );
}

export const usePublicationSearchSession = () => useContext(SessionContext);

/** Adds the mark for the open search match to the host's own decorations. */
export function useSearchMatchDecorations(
  decorations: readonly ReaderDecorationInput[] | undefined,
): readonly ReaderDecorationInput[] | undefined {
  const active = useContext(ActiveMatchContext);
  // Once a match was marked the list stays defined, so removing the mark is still sent to the frames.
  const usedRef = useRef(false);
  if (active) usedRef.current = true;
  const used = usedRef.current;
  return useMemo(() => {
    if (!active?.text?.highlight) return decorations ?? (used ? [] : undefined);
    return [
      ...(decorations ?? []),
      {
        id: SEARCH_MATCH_ID,
        locator: active.serialize(),
        style: { type: "highlight", tint: SEARCH_MATCH_TINT, enforceContrast: false },
        // Never a click target: the word may also open its Dictionary entry.
        activation: "tap",
      },
    ];
  }, [active, decorations, used]);
}
