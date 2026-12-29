"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";

import {
  audioBookClock,
  chapterIndexAt,
  progressChapters,
  trackStartTitles,
  type AudioBookClock,
  type AudioBookClockNavigator,
  type AudioProgressChapter,
  type AudioTimelineItemLike,
} from "../controls/progressScope";

/** How often the page looks at the player's time. */
const TICK_MS = 250;

export interface AudioClockSnapshot {
  /** Null until every track's length is known; the rest then covers the playing track. */
  book: AudioBookClock | null;
  chapters: AudioProgressChapter[];
  /** Index in `chapters`, or -1 before the first. */
  chapterIndex: number;
  position: number;
  total: number;
}

export interface AudioClockStore {
  get: () => AudioClockSnapshot;
  subscribe: (listener: () => void) => () => void;
  tick: () => void;
}

const EMPTY: AudioClockSnapshot = { book: null, chapters: [], chapterIndex: -1, position: 0, total: 0 };

// A measured length overrides only the playing track. Reuse the chapter
// starts only when both clocks use the manifest lengths throughout.
function switchTrack(book: AudioBookClock, href: string, duration: number, time: number): AudioBookClock | null {
  const { tracks, links } = book;
  if (tracks.some((track, index) => track.duration !== links[index].duration)) return null;
  const target = tracks.findIndex(track => track.href === href);
  if (target < 0 || (duration > 0 && duration !== tracks[target].duration)) return null;
  return { ...book, trackIndex: target, position: book.offsets[target] + time };
}

/**
 * Follows the navigator, whose time moves without a state change. The chapter
 * list is only rebuilt when the track or its length changes, so a folder with
 * a thousand files costs nothing between ticks.
 */
export const createAudioClock = (media: AudioBookClockNavigator): AudioClockStore => {
  let snapshot = EMPTY;
  let timeline: unknown;
  let timelineItems: AudioTimelineItemLike[] | undefined;
  let href: string | undefined;
  let duration = -1;
  const listeners = new Set<() => void>();

  const read = (): AudioClockSnapshot => {
    const nextTimeline = media.timeline();
    const nextHref = media.currentLocator()?.href.split("#")[0];
    const nextDuration = media.duration();
    const time = media.currentTime();
    if (nextTimeline === timeline && nextHref === href && nextDuration === duration) {
      const { book, chapters, total } = snapshot;
      const position = book ? book.offsets[book.trackIndex] + time : time;
      return { book, chapters, total, position, chapterIndex: chapterIndexAt(chapters, position) };
    }
    // Readium replaces items when the timeline depth changes.
    const reused = snapshot.book && nextTimeline === timeline && nextTimeline?.items === timelineItems &&
      nextHref !== undefined && nextHref !== href
      ? switchTrack(snapshot.book, nextHref, nextDuration, time)
      : null;
    timeline = nextTimeline;
    timelineItems = nextTimeline?.items;
    href = nextHref;
    duration = nextDuration;
    const book = reused ?? audioBookClock(media);
    if (book) {
      return { book, chapters: book.chapters, total: book.total, position: book.position, chapterIndex: chapterIndexAt(book.chapters, book.position) };
    }
    const items = (nextTimeline?.items ?? []).filter(item => item.references[0]?.split("#")[0] === href);
    const chapters = href
      ? progressChapters(items, [{ href, duration }], [0], trackStartTitles(nextTimeline?.tocLinks))
      : [];
    return { book: null, chapters, total: duration, position: time, chapterIndex: chapterIndexAt(chapters, time) };
  };

  const tick = () => {
    const next = read();
    if (
      next.position === snapshot.position && next.total === snapshot.total &&
      next.chapters === snapshot.chapters && next.book === snapshot.book
    ) return;
    snapshot = next;
    listeners.forEach(listener => listener());
  };

  return {
    get: () => snapshot,
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    tick,
  };
};

export const useAudioClockStore = (media: AudioBookClockNavigator): AudioClockStore => {
  const store = useMemo(() => createAudioClock(media), [media]);
  useEffect(() => {
    store.tick();
    const timer = setInterval(store.tick, TICK_MS);
    return () => clearInterval(timer);
  }, [store]);
  return store;
};

/** Re-renders only when the selected value changes. Select a primitive or a stable reference. */
export const useAudioClock = <T,>(store: AudioClockStore, select: (snapshot: AudioClockSnapshot) => T): T =>
  useSyncExternalStore(store.subscribe, () => select(store.get()), () => select(EMPTY));

export interface AudioChapterRow {
  title: string;
  /** Shown before the title; missing when the titles already carry numbers. */
  number?: number;
  start: number;
  duration: number;
}

const OWN_NUMBER = /^(?:chapter|ch\.?|part|track|section|episode|book)?\s*\d+\b/i;

/**
 * The chapter list as people read it. Files that repeat one title for every
 * part ("My Book", "My Book"…) or leave it out are named by `part` instead.
 */
export const chapterRows = (
  chapters: AudioProgressChapter[],
  total: number,
  part: (number: number) => string,
): AudioChapterRow[] => {
  const titles = chapters.map(chapter => chapter.title?.trim() ?? "");
  const repeated = titles.length > 1 && titles.every(title => title === titles[0]);
  const named = titles.map((title, index) => repeated || !title ? part(index + 1) : title);
  const ownNumbers = repeated || named.filter(title => OWN_NUMBER.test(title)).length > named.length / 2;
  return chapters.map((chapter, index) => ({
    title: named[index],
    number: ownNumbers ? undefined : index + 1,
    start: chapter.start,
    duration: Math.max(0, (chapters[index + 1]?.start ?? total) - chapter.start),
  }));
};

/** "1:02:03" or "4:05". */
export const formatClock = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds) || 0);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, "0");
  return hours > 0 ? `${ hours }:${ String(minutes).padStart(2, "0") }:${ rest }` : `${ minutes }:${ rest }`;
};
