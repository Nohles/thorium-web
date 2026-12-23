"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import type { Locator } from "@readium/shared";
import { Button } from "react-aria-components";
import { ThActionsKeys } from "@/preferences/models";
import { StatefulActionContainerProps } from "../models/actions";
import searchStyles from "./assets/styles/thorium-web.search.module.css";
import { StatefulSheetWrapper } from "../../Sheets/StatefulSheetWrapper";
import { ThFormSearchField } from "@/core/Components";
import { useDocking } from "../../Docking/hooks/useDocking";
import { useI18n } from "@/i18n/useI18n";
import { useAppDispatch, useAppSelector } from "@/lib/hooks";
import { setPendingSearchQuery } from "@/lib/readerReducer";
import { useReaderNavigation } from "../../Reader/ReaderNavigationContext";
import { usePublicationSearchSession } from "./PublicationSearchProvider";
import { useOpenSearchMatch, useSetSearchOpen } from "./useOpenSearchMatch";

const resultKey = (locator: Locator, index: number) =>
  `${locator.href}-${locator.locations.position ?? locator.locations.progression ?? index}`;

export const StatefulSearchContainer = ({
  triggerRef,
}: StatefulActionContainerProps) => {
  const { t } = useI18n();
  const profile = useAppSelector((state) => state.reader.profile);
  const actionState = useAppSelector((state) =>
    profile ? state.actions.keys[profile][ThActionsKeys.search] : undefined,
  );
  const pendingSearchQuery = useAppSelector(
    (state) => state.reader.pendingSearchQuery,
  );
  const dispatch = useAppDispatch();
  const docking = useDocking(ThActionsKeys.search);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [inputValue, setInputValue] = useState("");
  const session = usePublicationSearchSession();
  const { search: host } = useReaderNavigation();
  const openMatch = useOpenSearchMatch();
  const setOpen = useSetSearchOpen();
  const resetSearch = session?.reset;
  const runSearch = session?.search;
  const hasActiveMatch = session?.hasActiveMatch;
  const runSearchRef = useRef(runSearch);
  runSearchRef.current = runSearch;
  const wasOpenRef = useRef(false);

  const isOpen = Boolean(actionState?.isOpen);
  const activeIndex = session?.activeIndex ?? null;

  // Bring the open match back into view when the reader returns to the list.
  useEffect(() => {
    if (!isOpen || !hasActiveMatch?.()) return;
    const frame = requestAnimationFrame(() =>
      resultsRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" }));
    return () => cancelAnimationFrame(frame);
  }, [hasActiveMatch, isOpen]);

  useEffect(() => {
    if (isOpen) {
      requestAnimationFrame(() => inputRef.current?.focus());
      const query = pendingSearchQuery?.trim();
      if (query) {
        setInputValue(query);
        void runSearchRef.current?.(query);
      }
      wasOpenRef.current = true;
      return;
    }
    if (wasOpenRef.current) {
      // A search with an open match lives on in the result controls.
      // The match is set right before the panel closes, so ask rather than read the last render.
      if (!hasActiveMatch?.()) resetSearch?.();
      if (pendingSearchQuery) {
        dispatch(setPendingSearchQuery(null));
      }
      wasOpenRef.current = false;
    }
  }, [dispatch, hasActiveMatch, isOpen, pendingSearchQuery, resetSearch]);

  // Closing the result controls ends the search, so the next one starts empty.
  const query = session?.query ?? "";
  useEffect(() => {
    if (!isOpen) setInputValue(query);
  }, [isOpen, query]);

  if (!session?.isAvailable) return null;
  const search = session;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void search.search(inputValue);
  };

  const shown = search.locators.length;
  const resultCount = `${(search.total ?? shown).toLocaleString()} ${(search.total ?? shown) === 1 ? "result" : "results"}`;
  const resultSummary = search.isLoading && shown === 0
    ? "Searching…"
    : search.total !== undefined && shown < search.total
      ? `${shown.toLocaleString()} of ${resultCount}`
      : resultCount;

  return (
    <StatefulSheetWrapper
      sheetType={ docking.sheetType }
      sheetProps={{
        id: ThActionsKeys.search,
        triggerRef,
        heading: t("reader.search.title"),
        className: searchStyles.wrapper,
        placement: "bottom",
        isOpen,
        onOpenChange: setOpen,
        onClosePress: () => setOpen(false),
        docker: docking.getDocker(),
        // The sheet focuses the first control inside this, which is the search field.
        focusWithinRef: formRef,
      }}
    >
      <form ref={ formRef } className={ searchStyles.form } onSubmit={ handleSubmit }>
        <ThFormSearchField
          aria-label={ t("reader.search.title") }
          value={ inputValue }
          onChange={ setInputValue }
          onClear={ () => {
            setInputValue("");
            search.reset();
          } }
          className={ searchStyles.searchField }
          compounds={{
            input: {
              ref: inputRef,
              className: searchStyles.input,
              placeholder: host?.placeholder ?? t("reader.search.placeholder"),
            },
            searchIcon: {
              className: searchStyles.searchIcon,
              hidden: Boolean(inputValue),
            },
            clearButton: {
              className: searchStyles.clearButton,
              isDisabled: !inputValue,
              "aria-label": t("common.actions.clear"),
            },
          }}
        />
        <Button
          type="submit"
          className={ searchStyles.submit }
          isDisabled={ !inputValue.trim() || search.isLoading }
        >
          {search.isLoading && search.locators.length === 0 ? "Searching…" : t("common.actions.search")}
        </Button>
      </form>

      {host?.notice ? <div className={ searchStyles.notice } role="status">{host.notice}</div> : null}

      {search.matchMissing ? (
        <p className={ searchStyles.notice } role="alert">
          This match could not be opened. Search again to refresh the list.
        </p>
      ) : null}

      {search.error ? (
        <div className={ searchStyles.error } role="alert">
          <span>{search.error}</span>
          <Button className={ searchStyles.retry } onPress={ () => void search.search(search.query) }>
            Try again
          </Button>
        </div>
      ) : null}

      {search.query && !search.error ? (
        <div className={ searchStyles.summary } aria-live="polite">
          <span>{resultSummary}</span>
          <span className={ searchStyles.query }>“{search.query}”</span>
        </div>
      ) : null}

      {search.query && !search.isLoading && search.locators.length === 0 && !search.error ? (
        <div className={ searchStyles.empty }>
          <strong>No matches found</strong>
          <span>Try a shorter word or another phrase.</span>
        </div>
      ) : null}

      {search.locators.length > 0 ? (
        <div className={ searchStyles.results } ref={ resultsRef } role="group" aria-label="Search results">
          {search.locators.map((locator, index) => (
            <Button
              key={ resultKey(locator, index) }
              className={ searchStyles.result }
              aria-current={ index === activeIndex ? "true" : undefined }
              onPress={ () => void openMatch(index) }
            >
              <span className={ searchStyles.resultMeta }>
                <span>{locator.title || `Result ${index + 1}`}</span>
                {locator.locations.position ? <span>Position {locator.locations.position}</span> : null}
              </span>
              <span className={ searchStyles.snippet }>
                <span>{locator.text?.before}</span>
                <mark>{locator.text?.highlight}</mark>
                <span>{locator.text?.after}</span>
              </span>
            </Button>
          ))}
          {search.nextHref ? (
            <Button
              className={ searchStyles.loadMore }
              isDisabled={ search.isLoading }
              onPress={ () => void search.loadMore() }
            >
              {search.isLoading ? "Loading…" : "Load more results"}
            </Button>
          ) : null}
        </div>
      ) : null}
    </StatefulSheetWrapper>
  );
};
