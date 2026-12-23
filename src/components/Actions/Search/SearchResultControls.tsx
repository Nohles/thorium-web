"use client";

import { useEffect, useRef } from "react";
import { Button } from "react-aria-components";
import { useI18n } from "@/i18n/useI18n";
import { useAppSelector } from "@/lib/hooks";
import { ThActionsKeys } from "@/preferences/models";
import { useReaderNavigation } from "../../Reader/ReaderNavigationContext";
import SearchIcon from "./assets/icons/search.svg";
import UpIcon from "./assets/icons/chevron_up.svg";
import DownIcon from "./assets/icons/chevron_down.svg";
import CloseIcon from "./assets/icons/close.svg";
import styles from "./assets/styles/thorium-web.search.controls.module.css";
import { usePublicationSearchSession } from "./PublicationSearchProvider";
import { useOpenSearchMatch, useSetSearchOpen } from "./useOpenSearchMatch";

/** Steps through search matches on the page while the search panel is closed. */
export const SearchResultControls = () => {
  const { t } = useI18n();
  const session = usePublicationSearchSession();
  const { search: host, footer } = useReaderNavigation();
  const open = useOpenSearchMatch();
  const setSearchOpen = useSetSearchOpen();
  const isPanelOpen = useAppSelector((state) => {
    const profile = state.reader.profile;
    return profile ? Boolean(state.actions.keys[profile][ThActionsKeys.search]?.isOpen) : false;
  });

  // Stepping past the last loaded match loads the next batch first.
  const awaiting = useRef<number | null>(null);
  const loaded = session?.locators.length ?? 0;
  const isLoading = session?.isLoading ?? false;
  useEffect(() => {
    if (awaiting.current === null || isLoading) return;
    const index = awaiting.current;
    awaiting.current = null;
    if (index < loaded) void open(index);
  }, [isLoading, loaded, open]);

  const index = session?.activeIndex ?? null;
  const locator = index === null ? undefined : session?.locators[index];
  if (!session || index === null || !locator || isPanelOpen) return null;

  const total = session.total ?? loaded;
  const more = Boolean(session.nextHref);
  const next = () => {
    if (index + 1 < loaded) void open(index + 1);
    else if (more) {
      awaiting.current = index + 1;
      void session.loadMore();
    } else void open(0);
  };
  const count = `${ (index + 1).toLocaleString() } of ${ total.toLocaleString() }${ more && session.total === undefined ? "+" : "" }`;

  return (
    <div
      className={ styles.controls }
      data-placement={ host?.controlsPlacement?.(locator) ?? "bottom" }
      data-over-footer={ footer ? undefined : "" }
      role="group"
      aria-label={ t("reader.search.title") }
    >
      <Button className={ styles.query } onPress={ () => setSearchOpen(true) } aria-label={ `Show results for ${ session.query }` }>
        <SearchIcon aria-hidden="true" focusable="false" />
        <span>{ session.query }</span>
      </Button>
      <span className={ styles.count } aria-live="polite">{ isLoading ? "Loading…" : count }</span>
      <Button
        className={ styles.step }
        isDisabled={ isLoading || (index === 0 && more) || total < 2 }
        aria-label={ t("reader.search.actions.previous.compact") }
        onPress={ () => void open((index - 1 + loaded) % loaded) }
      >
        <UpIcon aria-hidden="true" focusable="false" />
      </Button>
      <Button
        className={ styles.step }
        isDisabled={ isLoading || total < 2 }
        aria-label={ t("reader.search.actions.next.compact") }
        onPress={ next }
      >
        <DownIcon aria-hidden="true" focusable="false" />
      </Button>
      <Button className={ styles.step } aria-label="Close search" onPress={ session.reset }>
        <CloseIcon aria-hidden="true" focusable="false" />
      </Button>
    </div>
  );
};
