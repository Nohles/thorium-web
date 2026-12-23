"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Locator, Publication } from "@readium/shared";
import type { ReaderSearch } from "../../Reader/ReaderNavigationContext";
import { searchPublicationPage } from "./searchPublication";

interface PublicationSearchState {
  error?: string;
  isLoading: boolean;
  locators: Locator[];
  nextHref?: string;
  query: string;
  total?: number;
}

const initialState: PublicationSearchState = {
  isLoading: false,
  locators: [],
  query: "",
};

/** Searches the publication's own search service, or `host` when the application supplies one. */
export function usePublicationSearch(publication: Publication | undefined, host?: ReaderSearch) {
  const [state, setState] = useState<PublicationSearchState>(initialState);
  // Hosts rebuild their callbacks on every render. That must not restart anything here.
  const hostRef = useRef(host);
  hostRef.current = host;
  const abortController = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    abortController.current?.abort();
    abortController.current = null;
  }, []);

  const reset = useCallback(() => {
    cancel();
    setState(initialState);
  }, [cancel]);

  const search = useCallback(async (query: string, append = false) => {
    const normalizedQuery = query.trim();
    const hostSearch = hostRef.current?.search;
    if ((!publication && !hostSearch) || !normalizedQuery) {
      reset();
      return;
    }

    cancel();
    const controller = new AbortController();
    abortController.current = controller;
    const nextHref = append ? state.nextHref : undefined;
    setState((current) => ({
      ...current,
      error: undefined,
      isLoading: true,
      locators: append ? current.locators : [],
      nextHref: append ? current.nextHref : undefined,
      query: normalizedQuery,
      total: append ? current.total : undefined,
    }));

    try {
      const page = hostSearch
        ? await hostSearch({ query: normalizedQuery, nextHref, signal: controller.signal })
        : await searchPublicationPage({
          publication: publication!,
          query: normalizedQuery,
          nextHref,
          signal: controller.signal,
        });
      if (controller.signal.aborted) return;
      setState((current) => ({
        error: undefined,
        isLoading: false,
        locators: append
          ? [...current.locators, ...page.locators]
          : page.locators,
        nextHref: page.nextHref,
        query: normalizedQuery,
        total: page.total,
      }));
    } catch (error) {
      if (controller.signal.aborted) return;
      setState((current) => ({
        ...current,
        error: error instanceof Error ? error.message : "Search failed.",
        isLoading: false,
      }));
    } finally {
      if (abortController.current === controller) {
        abortController.current = null;
      }
    }
  }, [cancel, publication, reset, state.nextHref]);

  useEffect(() => cancel, [cancel]);

  const start = useCallback((query: string) => search(query), [search]);
  const loadMore = useCallback(() => search(state.query, true), [search, state.query]);
  return useMemo(
    () => ({ ...state, cancel, loadMore, reset, search: start }),
    [cancel, loadMore, reset, start, state],
  );
}
