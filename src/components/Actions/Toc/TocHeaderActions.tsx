"use client";

import { TocViewPreferences } from "@/helpers/tocNavigator";
import { ThActionButton } from "@/core/Components/Buttons/ThActionButton";
import { useI18n } from "@/i18n/useI18n";

import readerSharedUI from "../../assets/styles/thorium-web.button.module.css";

const SortAscending = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M7 3.5a1 1 0 0 1 1 1v12.09l2.29-2.3a1 1 0 1 1 1.42 1.42l-4 4a1 1 0 0 1-1.42 0l-4-4a1 1 0 1 1 1.42-1.42L6 16.6V4.5a1 1 0 0 1 1-1Z" />
    <path d="M15.5 4h3.25a.75.75 0 0 1 .62 1.17L16.9 9h1.85a.75.75 0 0 1 0 1.5h-3.25a.75.75 0 0 1-.62-1.17L17.35 5.5H15.5a.75.75 0 0 1 0-1.5ZM17.25 13a.75.75 0 0 1 .75.75v5.75a.75.75 0 0 1-1.5 0v-4.6l-.47.3a.75.75 0 1 1-.8-1.26l1.62-1.03a.75.75 0 0 1 .4-.12Z" />
  </svg>
);

const SortDescending = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M7 20.5a1 1 0 0 1-1-1V7.41l-2.29 2.3A1 1 0 1 1 2.3 8.29l4-4a1 1 0 0 1 1.42 0l4 4a1 1 0 1 1-1.42 1.42L8 7.4V19.5a1 1 0 0 1-1 1Z" />
    <path d="M15.5 4h3.25a.75.75 0 0 1 .62 1.17L16.9 9h1.85a.75.75 0 0 1 0 1.5h-3.25a.75.75 0 0 1-.62-1.17L17.35 5.5H15.5a.75.75 0 0 1 0-1.5ZM17.25 13a.75.75 0 0 1 .75.75v5.75a.75.75 0 0 1-1.5 0v-4.6l-.47.3a.75.75 0 1 1-.8-1.26l1.62-1.03a.75.75 0 0 1 .4-.12Z" />
  </svg>
);

const GridIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h3A1.5 1.5 0 0 1 10 5.5v3A1.5 1.5 0 0 1 8.5 10h-3A1.5 1.5 0 0 1 4 8.5v-3Zm10 0A1.5 1.5 0 0 1 15.5 4h3A1.5 1.5 0 0 1 20 5.5v3a1.5 1.5 0 0 1-1.5 1.5h-3A1.5 1.5 0 0 1 14 8.5v-3Zm-10 10A1.5 1.5 0 0 1 5.5 14h3a1.5 1.5 0 0 1 1.5 1.5v3A1.5 1.5 0 0 1 8.5 20h-3A1.5 1.5 0 0 1 4 18.5v-3Zm10 0a1.5 1.5 0 0 1 1.5-1.5h3a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-3a1.5 1.5 0 0 1-1.5-1.5v-3Z" />
  </svg>
);

const ListIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M8 6a1 1 0 0 1 1-1h11a1 1 0 1 1 0 2H9a1 1 0 0 1-1-1Zm0 6a1 1 0 0 1 1-1h11a1 1 0 1 1 0 2H9a1 1 0 0 1-1-1Zm1 5a1 1 0 1 0 0 2h11a1 1 0 1 0 0-2H9ZM4.5 7.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm0 6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm0 6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />
  </svg>
);

/** Sort and grid/list toggles shown beside Close in the Contents header. */
export const TocHeaderActions = ({
  preferences,
  onChange
}: {
  preferences: TocViewPreferences;
  onChange: (patch: Partial<TocViewPreferences>) => void;
}) => {
  const { t } = useI18n();
  const ascending = preferences.sort === "asc";
  const grid = preferences.view === "grid";
  const sortLabel = ascending ? t("reader.tableOfContents.sort.toDescending") : t("reader.tableOfContents.sort.toAscending");
  const viewLabel = grid ? t("reader.tableOfContents.view.list") : t("reader.tableOfContents.view.grid");

  return (
    <>
      <ThActionButton
        className={ readerSharedUI.icon }
        aria-label={ sortLabel }
        onPress={ () => onChange({ sort: ascending ? "desc" : "asc" }) }
        compounds={ { label: sortLabel, tooltipTrigger: { delay: 600 }, tooltip: { className: readerSharedUI.tooltip } } }
      >
        { ascending ? <SortAscending /> : <SortDescending /> }
      </ThActionButton>
      <ThActionButton
        className={ readerSharedUI.icon }
        aria-label={ viewLabel }
        aria-pressed={ grid }
        onPress={ () => onChange({ view: grid ? "list" : "grid" }) }
        compounds={ { label: viewLabel, tooltipTrigger: { delay: 600 }, tooltip: { className: readerSharedUI.tooltip } } }
      >
        { grid ? <ListIcon /> : <GridIcon /> }
      </ThActionButton>
    </>
  );
};
