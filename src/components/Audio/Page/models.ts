import type { ComponentType, ReactNode, SVGProps } from "react";

/** One choice in the audiobook page's theme picker. */
export type ReaderAudioTheme = {
  id: string;
  label: string;
  background: string;
  text: string;
  /** Played part of the bar and selected items. Defaults to gold. */
  accent?: string;
  /** Drawn behind the page as a soft glow, with the artwork as its swatch. */
  isCover?: boolean;
};

export type ReaderAudioThemes = {
  items: ReaderAudioTheme[];
  selectedId: string;
  onSelect: (id: string) => void;
  /** Where the choice comes from, e.g. "This book only". */
  status?: string;
  /** Goes back to the reader's default. The button is hidden when omitted. */
  onUseDefault?: () => void;
};

export type ReaderAudioPanelProps = {
  /** Moves the audiobook with `move`, offers the way back, and starts playing. */
  jump: (move: () => void) => void;
  close: () => void;
};

/** An application-owned list that opens beside the player, like the chapters. */
export type ReaderAudioPanel = {
  id: string;
  label: string;
  Icon: ComponentType<SVGProps<SVGElement>>;
  /** A short line after the panel's title, e.g. "Up to chapter 5". */
  note?: ReactNode;
  Content: ComponentType<ReaderAudioPanelProps>;
};

/**
 * Opens audiobooks on the full audiobook page instead of the classic player,
 * with the application's own additions.
 */
export type ReaderAudioPage = {
  /** Render recovery beside the transport. A replacement stream keeps the original track locator. */
  renderPlaybackError?: (failure: {
    error: unknown;
    href: string;
    usingAlternate: boolean;
    retry: (alternate?: { href: string; type: string }) => void;
  }) => ReactNode;
  /** Line under the title. Defaults to the publication's authors and narrators. */
  byline?: string;
  /** Drawn in place of missing artwork. */
  coverFallback?: ReactNode;
  themes?: ReaderAudioThemes;
  /** Panels after Chapters in the top bar. Leave out the ones with nothing to show. */
  panels?: ReaderAudioPanel[];
  /** Adds a bookmark button next to speed, sleep and volume. */
  onBookmark?: () => void;
  /** Saved places, marked in the chapter list. */
  bookmarks?: { href: string; seconds: number }[];
};
