"use client";

import { createContext, useContext, type ComponentType, type ReactNode, type SVGProps } from "react";
import type { Locator } from "@readium/shared";
import type { PublicationSearchPage } from "../Actions/Search/searchPublication";
import type { ReaderAudioPage } from "../Audio/Page/models";
import type { ReaderHeaderLayout } from "./headerLayout";
import type { ThCollapsibilityVisibility } from "@/core/Components/Actions/hooks/useCollapsibility";

export type ComicContinueElsewhereAction = {
  /** Fully formed button label, e.g. "Continue on Source 2". */
  label: string;
  onContinue: () => void;
  /**
   * Where reading continues, shown in place of "No chapters left", e.g.
   * "Continues on Source 2:" / "Chapter 151".
   */
  nextLabel?: string;
  nextTitle?: string;
};

export type ReaderSourceOption = {
  id: string;
  /** Primary label shown in the header trigger and list. */
  label: string;
  /** Optional secondary text shown only in the open list (e.g. library name). */
  description?: string;
};

export type ReaderSourceSelection = {
  items: ReaderSourceOption[];
  selectedId: string;
  isLoading?: boolean;
  disabled?: boolean;
  onSelect: (sourceId: string) => void;
  /** Accessible name for the control. Falls back to i18n. */
  label?: string;
};

/**
 * An application-owned action rendered inside the reader header's actions bar,
 * alongside the built-in actions (settings, TOC, fullscreen…), so it shares
 * their look and collapses into the overflow menu the same way.
 */
export type ReaderHeaderActionItem = {
  /** Stable id; must not collide with built-in action keys. */
  id: string;
  label: string;
  Icon: ComponentType<SVGProps<SVGElement>>;
  onPress: () => void;
  /** Rendered as a pressed toggle when defined (e.g. page already bookmarked). */
  isActive?: boolean;
  /** Defaults to `label`. */
  tooltipLabel?: string;
  /** Defaults to `always`. */
  visibility?: ThCollapsibilityVisibility;
  /** Lower values collapse into the overflow menu first (built-ins default to 0, fullscreen -2, search -3). */
  collapsePriority?: number;
};

/**
 * Application-owned actions that tie the reader's settings to the app's
 * defaults, shown at the bottom of the settings panel (visual and audio).
 */
export type ReaderSettingsDefaults = {
  /** A short line above the buttons, e.g. "Text size differs from your defaults". */
  status?: string;
  /** Returns this item to the defaults. The button is hidden when omitted. */
  onReset?: () => void;
  /** Defaults to "Reset to my defaults". */
  resetLabel?: string;
  /** Disables the reset button, e.g. when nothing differs. */
  canReset?: boolean;
  /** Saves this item's settings as the defaults. The button is hidden when omitted. */
  onMakeDefault?: () => void;
  /** Defaults to "Make these my defaults". */
  makeDefaultLabel?: string;
  /** Disables the make-default button, e.g. when nothing differs. */
  canMakeDefault?: boolean;
};

/**
 * Application-owned search for publications whose text Readium cannot search,
 * such as scanned comic pages. It drives the same search panel and result
 * controls as the publication's own search service.
 */
export type ReaderSearch = {
  search: (request: { query: string; nextHref?: string; signal: AbortSignal }) => Promise<PublicationSearchPage>;
  /** Brings a result on screen. Return false when it cannot be opened. */
  go: (locator: Locator) => boolean | Promise<boolean>;
  /** Called when the reader leaves the results, to remove any mark on the page. */
  clear?: () => void;
  /** What is searched. Results are dropped when this changes. */
  scope?: string;
  placeholder?: string;
  /** Shown under the search field, e.g. how much of the publication can be searched so far. */
  notice?: ReactNode;
  /** Where the result controls sit, so they never cover the match. Defaults to the bottom. */
  controlsPlacement?: (locator: Locator) => "top" | "bottom";
};

export type ComicPageNavigation = (
  matches: (href: string) => boolean,
  matchesChapter?: (manifestUrl: string) => boolean,
) => boolean | Promise<boolean>;

export interface ReaderNavigation {
  /** Replaces the publication's own search service. */
  search?: ReaderSearch;
  /** Optional host controls for the visual reader's main settings panel. */
  extraSettings?: ReactNode;
  /** The layer shares the decoded page's positioning and scrolling container. */
  comicPageLayer?: ComponentType<{ image: HTMLImageElement }>;
  /**
   * Opens the first page that matches in the current reading mode. Pages of
   * chapters that are not loaded yet are only found with `matchesChapter`,
   * which picks the chapter to load by its manifest URL; the result is then a
   * promise.
   */
  comicPageNavigation?: { current: ComicPageNavigation | null };
  /** Href for the media item page (e.g. One Piece details). */
  publicationHref?: string;
  /** Href for the app home / root route. */
  homeHref?: string;
  /**
   * Multi-source selector for the reader header.
   * Hidden automatically when fewer than two items are provided.
   */
  sources?: ReaderSourceSelection;
  /** Application-owned controls rendered in the reader header. */
  headerActions?: ReactNode;
  /**
   * Application-owned actions rendered as icons in the header actions bar,
   * before the built-in actions.
   */
  headerActionItems?: ReaderHeaderActionItem[];
  /**
   * Which header buttons show, in what order, and which stay in the overflow
   * menu, covering `headerActionItems` and the built-in actions alike. Without
   * it both keep their own order and visibility. May change while reading.
   */
  headerLayout?: ReaderHeaderLayout;
  /**
   * Application-owned bar rendered in place of the built-in footer (progression
   * and pagination). It sits in the layout flow, so the publication is sized
   * above it, and it stays visible in immersive mode.
   */
  footer?: ReactNode;
  /**
   * Shown on the last-chapter exit page when another Media source can continue
   * reading past the current source's end.
   */
  continueElsewhere?: ComicContinueElsewhereAction;
  /** Reset and make-default actions shown at the bottom of the settings panel. */
  settingsDefaults?: ReaderSettingsDefaults;
  /** Shows audiobooks on the full audiobook page, with the app's additions. */
  audioPage?: ReaderAudioPage;
}

export type {
  ReaderAudioPage,
  ReaderAudioPanel,
  ReaderAudioPanelProps,
  ReaderAudioTheme,
  ReaderAudioThemes,
} from "../Audio/Page/models";

export type { ReaderHeaderLayout } from "./headerLayout";

const ReaderNavigationContext = createContext<ReaderNavigation>({});

export const ReaderNavigationProvider = ReaderNavigationContext.Provider;

export const useReaderNavigation = () => useContext(ReaderNavigationContext);
