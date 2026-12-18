"use client";

import {
  CSSProperties,
  FocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";

import {
  Button,
  Collection,
  Key,
  ListLayout,
  Rect,
  Selection,
  Tree,
  TreeItem,
  TreeItemContent,
  Virtualizer
} from "react-aria-components";

import { TocItem } from "@/helpers/buildTocTree";
import {
  chapterNumberFromTitle,
  DEFAULT_TOC_VIEW_PREFERENCES,
  flattenTocTree,
  tocGridSections,
  tocMatchRange,
  tocTileLabel,
  TocViewPreferences
} from "@/helpers/tocNavigator";
import { ThFormSearchField } from "@/core/Components";

import Chevron from "./assets/icons/chevron_right.svg";
import tocStyles from "./assets/styles/thorium-web.toc.module.css";

import { useI18n } from "@/i18n/useI18n";
import { findScroller, TocFastScroll, TocScrollMetrics } from "./TocFastScroll";

export interface TocContentProps {
  filterValue: string;
  onFilterChange: (value: string) => void;
  displayedTocTree: TocItem[];
  tocTree: TocItem[] | undefined;
  tocEntry: Key | string | undefined;
  expandedKeys: Set<Key>;
  onExpandedChange: (keys: Set<Key>) => void;
  onSelectionChange: (keys: Selection) => void;
  isRTL?: boolean;
  treeRef?: RefObject<HTMLDivElement | null>;
  searchInputRef?: RefObject<HTMLInputElement | null>;
  /** Sort order and list or grid view; the tree arrives already sorted. */
  preferences?: TocViewPreferences;
  compounds?: {
    tree?: { className?: string };
    treeWrapper?: { className?: string };
  };
}

// Matches the min-height of .treeItem. Replaced by the measured height once rows render.
const ESTIMATED_ROW_HEIGHT = 46;
// Upper bound for centering the current entry while the sheet opens and rows are measured.
const MAX_SCROLL_SETTLE_MS = 1500;

// Median height of the rendered rows, so a few wrapped titles don't skew it
const measureRowHeight = (tree: HTMLElement): number | null => {
  const heights = Array.from(tree.querySelectorAll<HTMLElement>("[role='row']"), row => row.getBoundingClientRect().height)
    .filter(height => height > 0)
    .sort((a, b) => a - b);
  return heights.length ? heights[Math.floor(heights.length / 2)] : null;
};

const getScrollParent = (element: HTMLElement | null): HTMLElement | null => {
  let parent = element?.parentElement ?? null;
  while (parent) {
    const { overflowY } = getComputedStyle(parent);
    if ((overflowY === "auto" || overflowY === "scroll") && parent.scrollHeight > parent.clientHeight) return parent;
    parent = parent.parentElement;
  }
  return null;
};

const CheckIcon = () => (
  <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <circle cx="8" cy="8" r="7" className={ tocStyles.readMarkDisc } />
    <path d="m5 8.2 2 2 4-4.1" className={ tocStyles.readMarkTick } />
  </svg>
);

const Highlighted = ({ title, query }: { title: string; query: string }): ReactNode => {
  const range = query ? tocMatchRange(title, query) : null;
  if (!range) return title;
  return (
    <>
      { title.slice(0, range.start) }
      <mark className={ tocStyles.match }>{ title.slice(range.start, range.end) }</mark>
      { title.slice(range.end) }
    </>
  );
};

export const TocContent = ({
  filterValue,
  onFilterChange,
  displayedTocTree,
  tocTree,
  tocEntry,
  expandedKeys,
  onExpandedChange,
  onSelectionChange,
  isRTL = false,
  treeRef,
  searchInputRef,
  preferences = DEFAULT_TOC_VIEW_PREFERENCES,
  compounds,
}: TocContentProps) => {
  const { t } = useI18n();
  const grid = preferences.view === "grid";
  const listRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  // Reading order decides what counts as read: everything before the current entry.
  const readingOrder = useMemo(() => {
    const order = new Map<string, number>();
    flattenTocTree(tocTree || []).forEach((item, index) => order.set(item.id, index));
    return order;
  }, [tocTree]);
  const total = readingOrder.size;
  const currentPosition = tocEntry != null ? readingOrder.get(String(tocEntry)) : undefined;
  const isRead = useCallback(
    (id: string) => currentPosition != null && (readingOrder.get(id) ?? Infinity) < currentPosition,
    [readingOrder, currentPosition]
  );
  const showReadMarks = currentPosition != null && currentPosition > 0;
  const titleById = useMemo(() => {
    const titles = new Map<string, string>();
    flattenTocTree(tocTree || []).forEach(item => titles.set(item.id, item.title));
    return titles;
  }, [tocTree]);

  // Long TOCs (thousands of entries) took seconds to mount when every row was rendered,
  // so only the rows in view are rendered. The sheet stays the scroll container:
  // React Aria's Virtualizer follows ancestor scrolling.
  const layout = useMemo(() => new ListLayout(), []);
  // Rows above the rendered window are placed at the estimated height, so when real rows are
  // taller or shorter (fonts, display scaling), every scroll moves the current entry's layout
  // position. Use the measured height so positions hold still while the entry is centered.
  const [estimatedRowHeight, setEstimatedRowHeight] = useState(ESTIMATED_ROW_HEIGHT);
  const estimatedRowHeightRef = useRef(estimatedRowHeight);
  estimatedRowHeightRef.current = estimatedRowHeight;
  const layoutOptions = useMemo(() => ({ estimatedRowHeight }), [estimatedRowHeight]);

  // A deep chapter can leave the virtualized list at the end of a new search,
  // with the highest ranked matches outside the rendered window.
  useLayoutEffect(() => {
    if (!filterValue) return;
    const scroller = findScroller(listRef.current);
    if (scroller) scroller.scrollTop = 0;
  }, [filterValue]);

  // Center the current entry when the TOC opens. Rows outside the rendered window can't be
  // relied on: React Aria keeps the selected row mounted but draws it at a stale position
  // until it is in view, so the sheet's focus and scrollIntoView logic sends the list to the
  // wrong place (usually near the top). Scroll to the entry's layout position instead, and
  // keep correcting while rendered rows are measured and shift it, until the row is drawn
  // where the layout says. Re-runs when parents expand since that changes the layout.
  const pendingScrollRef = useRef(false);
  useEffect(() => {
    pendingScrollRef.current = !filterValue;
  }, [tocEntry, filterValue]);

  useEffect(() => {
    if (grid || !tocEntry || filterValue || !pendingScrollRef.current) return;

    const deadline = performance.now() + MAX_SCROLL_SETTLE_MS;
    let frame = 0;
    let isFirstCheck = true;
    let stableFrames = 0;
    let scroller: HTMLElement | null = null;

    // Don't fight the user once they start scrolling or navigating
    const onUserInput = () => stop();
    const userEvents = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    const setScroller = (next: HTMLElement | null) => {
      if (next === scroller) return;
      userEvents.forEach(type => scroller?.removeEventListener(type, onUserInput));
      scroller = next;
      userEvents.forEach(type => scroller?.addEventListener(type, onUserInput, { passive: true }));
    };
    const stop = () => {
      pendingScrollRef.current = false;
      cancelAnimationFrame(frame);
      setScroller(null);
    };

    const step = () => {
      const tree = treeRef?.current ?? null;
      setScroller(getScrollParent(tree));

      const measuredRowHeight = tree ? measureRowHeight(tree) : null;
      if (measuredRowHeight && Math.abs(measuredRowHeight - estimatedRowHeightRef.current) > 0.5) {
        estimatedRowHeightRef.current = measuredRowHeight;
        setEstimatedRowHeight(measuredRowHeight);
        frame = requestAnimationFrame(step);
        return;
      }

      const rect = layout.getLayoutInfo(tocEntry)?.rect;

      if (tree && scroller && rect) {
        const treeRect = tree.getBoundingClientRect();
        const treeTop = treeRect.top - scroller.getBoundingClientRect().top + scroller.scrollTop;
        const rowTop = treeTop + rect.y;

        // Entry changed while it was already in view (e.g. picked from a docked TOC): leave it be
        if (isFirstCheck && rowTop >= scroller.scrollTop && rowTop + rect.height <= scroller.scrollTop + scroller.clientHeight) {
          stop();
          return;
        }
        isFirstCheck = false;

        // Wrapped titles can still shift the target by a few pixels per scroll, and chasing
        // them exactly flips between two positions every frame. Ignore offsets under a row.
        const target = Math.round(rowTop - (scroller.clientHeight - rect.height) / 2);
        const tolerance = Math.max(rect.height, ESTIMATED_ROW_HEIGHT);
        const needsScroll = Math.abs(scroller.scrollTop - target) > tolerance;
        if (needsScroll) scroller.scrollTop = target;

        const row = tree.querySelector<HTMLElement>("[role='row'][data-selected]");
        const rowRect = row?.getBoundingClientRect();
        const scrollerRect = scroller.getBoundingClientRect();
        const isDrawnInView = !!rowRect && rowRect.top >= scrollerRect.top && rowRect.bottom <= scrollerRect.bottom;
        stableFrames = !needsScroll && isDrawnInView ? stableFrames + 1 : 0;
        if (stableFrames >= 3) {
          stop();
          return;
        }
      }

      if (performance.now() < deadline) {
        frame = requestAnimationFrame(step);
      } else {
        stop();
      }
    };

    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      setScroller(null);
    };
  }, [grid, tocEntry, filterValue, expandedKeys, layout, treeRef]);

  // Where an entry sits in the scroller's content, in either view.
  const entryRect = useCallback((id: string, scroller: HTMLElement): { top: number; height: number } | null => {
    const scrollerTop = scroller.getBoundingClientRect().top - scroller.scrollTop;
    if (grid) {
      const tile = gridRef.current?.querySelector<HTMLElement>(`[data-toc-id="${ CSS.escape(id) }"]`);
      if (!tile) return null;
      const rect = tile.getBoundingClientRect();
      return { top: rect.top - scrollerTop, height: rect.height };
    }
    const tree = treeRef?.current;
    const rect = layout.getLayoutInfo(id)?.rect;
    if (!tree || !rect) return null;
    return { top: tree.getBoundingClientRect().top - scrollerTop + rect.y, height: rect.height };
  }, [grid, layout, treeRef]);

  // The entry at the top of the visible list, kept so sort and view changes can hold the reader's place.
  const anchorRef = useRef<string | null>(null);
  const occludedRef = useRef(0);
  const entryIdAt = useCallback((clientX: number, clientY: number): string | null => {
    // The list renders only rows in view, and after a jump they appear a frame or two later,
    // so ask the layout which row covers the point instead of the DOM.
    const tree = treeRef?.current;
    if (!grid && tree) {
      const y = clientY - tree.getBoundingClientRect().top;
      const info = layout.getVisibleLayoutInfos(new Rect(0, Math.max(0, y), 1, 1))
        .find(candidate => candidate.type === "item" && candidate.rect.y <= y && candidate.rect.maxY >= y);
      if (info?.key != null) return String(info.key);
    }
    const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    const holder = hit?.closest<HTMLElement>("[data-toc-id]")
      ?? hit?.closest<HTMLElement>("[role='row']")?.querySelector<HTMLElement>("[data-toc-id]");
    return holder?.dataset.tocId ?? null;
  }, [grid, layout, treeRef]);

  // Back-to-current button: which way the current entry is, or null when it's on screen.
  const [backDirection, setBackDirection] = useState<"up" | "down" | null>(null);
  const onListScroll = useCallback(({ scroller, occludedTop }: TocScrollMetrics) => {
    occludedRef.current = occludedTop;
    const list = listRef.current;
    if (list) {
      const listRect = list.getBoundingClientRect();
      const top = Math.max(scroller.getBoundingClientRect().top + occludedTop, listRect.top) + 6;
      const id = entryIdAt(listRect.left + Math.min(48, listRect.width / 2), top);
      if (id) anchorRef.current = id;
    }
    let next: "up" | "down" | null = null;
    if (tocEntry != null && !filterValue) {
      const rect = entryRect(String(tocEntry), scroller);
      if (rect) {
        const viewTop = scroller.scrollTop + occludedTop;
        const viewBottom = scroller.scrollTop + scroller.clientHeight;
        if (rect.top + rect.height < viewTop) next = "up";
        else if (rect.top > viewBottom) next = "down";
      }
    }
    setBackDirection(prev => (prev === next ? prev : next));
  }, [entryIdAt, entryRect, tocEntry, filterValue]);

  const scrollEntryTo = useCallback((id: string, position: "center" | "top", smooth = false) => {
    const scroller = findScroller(listRef.current);
    if (!scroller) return false;
    const rect = entryRect(id, scroller);
    if (!rect) return false;
    const visible = scroller.clientHeight - occludedRef.current;
    const top = position === "center"
      ? rect.top - occludedRef.current - (visible - rect.height) / 2
      : rect.top - occludedRef.current;
    scroller.scrollTo({ top: Math.max(0, top), behavior: smooth ? "smooth" : "auto" });
    return true;
  }, [entryRect]);

  const backToCurrent = () => {
    if (tocEntry == null) return;
    scrollEntryTo(String(tocEntry), "center", true);
  };

  // Hold the reader's place across sort and view changes; center the current entry when the grid opens.
  const lastPreferencesRef = useRef(preferences);
  const placedGridRef = useRef(false);
  useLayoutEffect(() => {
    const last = lastPreferencesRef.current;
    lastPreferencesRef.current = preferences;
    const changed = last.sort !== preferences.sort || last.view !== preferences.view;
    let target: { id: string; position: "center" | "top" } | null = null;
    if (changed && anchorRef.current && !filterValue) {
      target = { id: anchorRef.current, position: "top" };
    } else if (grid && !placedGridRef.current && tocEntry != null && !filterValue) {
      target = { id: String(tocEntry), position: "center" };
    }
    if (grid) placedGridRef.current = true;
    if (!target) return;
    pendingScrollRef.current = false;
    let tries = 0;
    let frame = 0;
    // The virtualized list lays rows out over a few frames.
    const attempt = () => {
      if (scrollEntryTo(target.id, target.position) && tries > 1) return;
      if (++tries < 6) frame = requestAnimationFrame(attempt);
    };
    attempt();
    return () => cancelAnimationFrame(frame);
  }, [preferences, grid, tocEntry, filterValue, scrollEntryTo]);

  // The sticky search bar and the bubble need the sheet's own background, which differs by sheet type.
  useLayoutEffect(() => {
    const list = listRef.current;
    const host = list?.parentElement;
    if (!list || !host) return;
    let node: HTMLElement | null = host;
    while (node) {
      const color = getComputedStyle(node).backgroundColor;
      if (color && color !== "transparent" && !/rgba\(.*,\s*0\)$/.test(color)) {
        host.style.setProperty("--toc-surface", color);
        return;
      }
      node = node.parentElement;
    }
  }, []);

  // React Aria scrolls focused rows within the Tree, which isn't the scroll container here.
  // Rows that scroll into view get measured and can push the focused row down,
  // so keep it in view for a few frames while the layout settles.
  const keepFocusedRowInView = useCallback((event: FocusEvent<HTMLDivElement>) => {
    const row = (event.target as HTMLElement).closest?.("[role='row']");
    // While the current entry is being centered, its row may be drawn at a stale position
    if (!row || pendingScrollRef.current) return;
    let frames = 4;
    const step = () => {
      if (!row.isConnected || document.activeElement !== row) return;
      row.scrollIntoView({ block: "nearest" });
      if (--frames > 0) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, []);

  const bubbleLabel = useCallback((clientX: number, clientY: number) => {
    const id = entryIdAt(clientX, clientY);
    if (!id) return null;
    const position = readingOrder.get(id);
    return {
      title: titleById.get(id) ?? "",
      detail: position != null
        ? t("reader.tableOfContents.position", { position: (position + 1).toLocaleString(), total: total.toLocaleString() })
        : undefined
    };
  }, [entryIdAt, readingOrder, titleById, total, t]);

  const select = (id: string) => onSelectionChange(new Set([id]));

  // Grid: arrow keys move between tiles; only one tile is a tab stop.
  const onGridKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const tile = (event.target as HTMLElement).closest<HTMLElement>("[data-toc-id]");
    if (!tile || !gridRef.current) return;
    const tiles = Array.from(gridRef.current.querySelectorAll<HTMLElement>("[data-toc-id]"));
    const index = tiles.indexOf(tile);
    const columns = getComputedStyle(tile.parentElement!).gridTemplateColumns.split(" ").length || 1;
    const forward = isRTL ? -1 : 1;
    const delta: Record<string, number> = {
      ArrowRight: forward,
      ArrowLeft: -forward,
      ArrowDown: columns,
      ArrowUp: -columns,
      Home: -index,
      End: tiles.length - 1 - index
    };
    if (!(event.key in delta)) return;
    event.preventDefault();
    const next = tiles[Math.min(tiles.length - 1, Math.max(0, index + delta[event.key]))];
    if (next) {
      tile.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
      next.scrollIntoView({ block: "nearest" });
    }
  };

  if (!tocTree || tocTree.length === 0) {
    return <div className={ tocStyles.empty }>{ t("reader.tableOfContents.emptyState.description") }</div>;
  }

  const matchCount = filterValue ? displayedTocTree.length : 0;
  const currentNumber = tocEntry != null ? chapterNumberFromTitle(titleById.get(String(tocEntry))) : null;
  const backLabel = currentNumber != null
    ? t("reader.tableOfContents.backToChapter", { number: currentNumber.toLocaleString() })
    : t("reader.tableOfContents.backToCurrent");
  const firstTileId = (filterValue ? displayedTocTree : []).length
    ? displayedTocTree[0]?.id
    : (tocEntry != null ? String(tocEntry) : displayedTocTree[0]?.id);

  const renderTile = (item: TocItem, fallbackIndex: number) => {
    const current = item.id === tocEntry;
    const read = isRead(item.id);
    return (
      <button
        key={ item.id }
        type="button"
        className={ tocStyles.tile }
        data-toc-id={ item.id }
        data-current={ current || undefined }
        data-selected={ current || undefined }
        data-read={ read || undefined }
        tabIndex={ item.id === firstTileId ? 0 : -1 }
        title={ item.title }
        aria-label={ read ? t("reader.tableOfContents.readEntry", { title: item.title }) : item.title }
        aria-current={ current ? "location" : undefined }
        onClick={ () => select(item.id) }
      >
        { tocTileLabel(item.title, readingOrder.get(item.id) ?? fallbackIndex) }
      </button>
    );
  };

  const gridSections = grid
    ? (filterValue ? [{ key: "results", title: "", items: displayedTocTree }] : tocGridSections(displayedTocTree))
    : [];

  return (
    <>
      <div className={ tocStyles.toolbar }>
        <ThFormSearchField
          aria-label={ t("common.actions.search") }
          value={ filterValue }
          onChange={ onFilterChange }
          onClear={ () => onFilterChange("") }
          // Enter opens the best match, so "93" then Enter goes straight to chapter 93.
          onSubmit={ () => { if (filterValue && displayedTocTree[0]) select(displayedTocTree[0].id); } }
          className={ tocStyles.search }
          compounds={ {
            label: { className: tocStyles.searchLabel },
            input: {
              ref: searchInputRef,
              className: tocStyles.searchInput,
              placeholder: t("reader.tableOfContents.searchPlaceholder")
            },
            searchIcon: { className: tocStyles.searchIcon, hidden: !!filterValue },
            clearButton: {
              className: tocStyles.clearButton,
              isDisabled: !filterValue,
              "aria-label": t("common.actions.clear")
            }
          } }
        />
        { filterValue && (
          <div className={ tocStyles.matchCount } aria-live="polite">
            { t("reader.tableOfContents.matches", { count: matchCount, total: total.toLocaleString() }) }
          </div>
        ) }
      </div>
      <div ref={ listRef } className={ tocStyles.listArea } data-read-marks={ showReadMarks || undefined }>
        <TocFastScroll
          listRef={ listRef }
          labelAt={ bubbleLabel }
          onScroll={ onListScroll }
          ariaLabel={ t("reader.tableOfContents.fastScroll") }
          layoutKey={ `${ preferences.view }|${ preferences.sort }|${ filterValue }|${ total }` }
        />
        { filterValue && matchCount === 0 ? (
          <div className={ tocStyles.noMatch }>
            <strong>{ t("reader.tableOfContents.noMatch.title", { query: filterValue.trim() }) }</strong>
            <span>{ t("reader.tableOfContents.noMatch.description") }</span>
          </div>
        ) : grid ? (
          <div
            ref={ node => {
              gridRef.current = node;
              if (treeRef) treeRef.current = node;
            } }
            className={ tocStyles.grid }
            role="group"
            aria-label={ t("reader.toc.entries") }
            dir={ isRTL ? "rtl" : "ltr" }
            onKeyDown={ onGridKeyDown }
          >
            { gridSections.map(section => (
              <section
                key={ section.key }
                className={ tocStyles.gridSection }
              >
                { section.title && <h3 className={ tocStyles.gridHeading }>{ section.title }</h3> }
                <div className={ tocStyles.gridTiles }>
                  { section.items.map((item, index) => renderTile(item, index)) }
                </div>
              </section>
            )) }
          </div>
        ) : (
          <div { ...compounds?.treeWrapper } onFocus={ keepFocusedRowInView }>
          <Virtualizer layout={ layout } layoutOptions={ layoutOptions }>
          <Tree
            ref={ treeRef }
            aria-label={ t("reader.toc.entries") }
            selectionMode="single"
            items={ displayedTocTree }
            className={ [tocStyles.tree, compounds?.tree?.className].filter(Boolean).join(" ") }
            onSelectionChange={ onSelectionChange }
            selectedKeys={ tocEntry ? [tocEntry] : [] }
            expandedKeys={ expandedKeys }
            onExpandedChange={ onExpandedChange }
            dir={ isRTL ? "rtl" : "ltr" }
          >
            { function renderItem(item) {
              const read = isRead(item.id);
              return (
                <TreeItem
                  className={ tocStyles.treeItem }
                  textValue={ item.title || "" }
                  aria-label={ read ? t("reader.tableOfContents.readEntry", { title: item.title }) : item.title }
                >
                  <TreeItemContent>
                    { item.children && (
                      <Button
                        slot="chevron"
                        className={ tocStyles.treeItemButton }
                        style={ { transform: isRTL ? "scaleX(-1)" : "none" } as CSSProperties }
                      >
                        <Chevron aria-hidden="true" focusable="false" />
                      </Button>
                    ) }
                    { showReadMarks && <span className={ tocStyles.readMark }>{ read && <CheckIcon /> }</span> }
                    <div className={ tocStyles.treeItemText } data-toc-id={ item.id }>
                      <div className={ tocStyles.treeItemTextTitle }>
                        <Highlighted title={ item.title } query={ filterValue } />
                      </div>
                      { item.position && <div className={ tocStyles.treeItemTextPosition }>{ item.position }</div> }
                    </div>
                  </TreeItemContent>
                  <Collection items={ item.children }>
                    { renderItem }
                  </Collection>
                </TreeItem>
              );
            } }
          </Tree>
          </Virtualizer>
          </div>
        ) }
        { backDirection && (
          <div className={ tocStyles.backDock }>
            <button type="button" className={ tocStyles.backButton } onClick={ backToCurrent }>
              <span aria-hidden="true">{ backDirection === "up" ? "↑" : "↓" }</span>
              { backLabel }
            </button>
          </div>
        ) }
      </div>
    </>
  );
};
