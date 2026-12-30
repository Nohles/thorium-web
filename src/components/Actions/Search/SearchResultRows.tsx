"use client";

import { memo } from "react";
import type { Locator } from "@readium/shared";
import { Button } from "react-aria-components";
import searchStyles from "./assets/styles/thorium-web.search.module.css";

const resultKey = (locator: Locator, index: number) =>
  `${locator.href}-${locator.locations.position ?? locator.locations.progression ?? index}`;

interface SearchResultRowsProps {
  locators: readonly Locator[];
  activeIndex: number | null;
  openMatch: (index: number) => void;
}

// Editing the draft query leaves the last submitted search on screen.
export const SearchResultRows = memo(function SearchResultRows({
  locators,
  activeIndex,
  openMatch,
}: SearchResultRowsProps) {
  return locators.map((locator, index) => (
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
  ));
});
