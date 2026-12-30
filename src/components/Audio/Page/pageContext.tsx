"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { useNavigator } from "@/core/Navigator";
import { useI18n } from "@/i18n/useI18n";
import { useAppDispatch, useAppSelector } from "@/lib/hooks";
import { setActionOpen } from "@/lib/actionsReducer";

import { chapterEndAt, defaultAudioProgressScope, seekBookTime, type AudioBookClockNavigator, type AudioProgressScope } from "../controls/progressScope";
import { chapterRows, useAudioClock, useAudioClockStore, type AudioChapterRow, type AudioClockStore } from "./audioClock";
import type { AudioPagePalette } from "./audioPalette";

/** How long the way back stays on offer after a jump. */
const UNDO_MS = 12_000;
/** A drag on the bar this long counts as a jump worth undoing. */
const JUMP_SECONDS = 60;
/** Past this many seconds, "previous" returns to the start of the chapter. */
const RESTART_SECONDS = 4;

type PageMedia = AudioBookClockNavigator & { play: () => void; pause: () => void; isPlaying: () => boolean };

export interface AudioPageValue {
  clock: AudioClockStore;
  palette: AudioPagePalette;
  rows: AudioChapterRow[];
  /** False for a book that is one long recording. */
  hasChapters: boolean;
  isCompact: boolean;
  isReady: boolean;
  scope: AudioProgressScope;
  /** Where the listener was before the last jump, in book seconds. */
  undo: number | null;
  goBack: () => void;
  /** Runs `move`, offers the way back, and starts playing. */
  jump: (move: () => void) => void;
  seek: (seconds: number) => void;
  goToChapter: (index: number) => void;
  step: (direction: -1 | 1) => void;
  toggle: () => void;
  /** The sleep timer length last picked, in minutes. */
  sleepMinutes: number | null;
  setSleepMinutes: (minutes: number | null) => void;
}

const AudioPageContext = createContext<AudioPageValue | null>(null);
export const AudioPageProvider = AudioPageContext.Provider;

export const useAudioPage = () => {
  const value = useContext(AudioPageContext);
  if (!value) throw new Error("useAudioPage must be used inside the audiobook page");
  return value;
};

/** The navigator's functions are stable, the object holding them is not. */
export const usePageMedia = (): PageMedia => {
  const { currentTime, duration, seek, go, currentLocator, timeline, play, pause, isPlaying } = useNavigator().media;
  return useMemo(
    () => ({ currentTime, duration, seek, go, currentLocator, timeline, play, pause, isPlaying }) as unknown as PageMedia,
    [currentTime, duration, seek, go, currentLocator, timeline, play, pause, isPlaying],
  );
};

export const useAudioPageValue = (palette: AudioPagePalette, isCompact: boolean): AudioPageValue => {
  const { t } = useI18n();
  const media = usePageMedia();
  const clock = useAudioClockStore(media);
  const chapters = useAudioClock(clock, snapshot => snapshot.chapters);
  const total = useAudioClock(clock, snapshot => snapshot.total);
  const isReady = useAppSelector(state => state.player.isTrackReady);
  const storedScope = useAppSelector(state => state.audioSettings.progressScope) ?? defaultAudioProgressScope;
  const [undo, setUndo] = useState<number | null>(null);
  const [sleepMinutes, setSleepMinutes] = useState<number | null>(null);

  useEffect(() => {
    if (undo === null) return;
    const timer = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [undo]);

  const rows = useMemo(
    () => chapterRows(chapters, total, number => t("audio.page.part", { number })),
    [chapters, total, t],
  );
  const hasChapters = rows.length > 1;

  const moveTo = useCallback((seconds: number) => {
    const { book } = clock.get();
    if (book) seekBookTime(media, book, seconds);
    else media.seek(seconds);
    clock.tick();
  }, [clock, media]);

  const seek = useCallback((seconds: number) => {
    const { position } = clock.get();
    if (Math.abs(seconds - position) > JUMP_SECONDS) setUndo(position);
    moveTo(seconds);
  }, [clock, moveTo]);

  const jump = useCallback((move: () => void) => {
    setUndo(clock.get().position);
    move();
    clock.tick();
    if (!media.isPlaying()) media.play();
  }, [clock, media]);

  const goToChapter = useCallback((index: number) => {
    const target = clock.get().chapters[index];
    if (target) jump(() => moveTo(target.start));
  }, [clock, jump, moveTo]);

  const step = useCallback((direction: -1 | 1) => {
    const { chapters: list, chapterIndex, position, total: end } = clock.get();
    if (direction > 0) {
      const next = chapterEndAt({ chapters: list, total: end }, position);
      if (next < end) { setUndo(position); moveTo(next); }
      return;
    }
    const current = list[chapterIndex];
    const target = current && position - current.start > RESTART_SECONDS ? current : list[Math.max(0, chapterIndex - 1)];
    setUndo(position);
    moveTo(target?.start ?? 0);
  }, [clock, moveTo]);

  const goBack = useCallback(() => {
    if (undo === null) return;
    setUndo(null);
    moveTo(undo);
  }, [moveTo, undo]);

  const toggle = useCallback(() => {
    if (media.isPlaying()) media.pause();
    else media.play();
  }, [media]);

  return useMemo(() => ({
    clock, palette, rows, hasChapters, isCompact, isReady,
    scope: hasChapters ? storedScope : "book" as const,
    undo, goBack, jump, seek, goToChapter, step, toggle, sleepMinutes, setSleepMinutes,
  }), [clock, palette, rows, hasChapters, isCompact, isReady, storedScope, undo, goBack, jump, seek, goToChapter, step, toggle, sleepMinutes]);
};

/** A menu's open state, shared with the keyboard shortcuts of the classic player. */
export const useActionOpen = (key: string): [boolean, (isOpen: boolean) => void] => {
  const profile = useAppSelector(state => state.reader.profile);
  const isOpen = useAppSelector(state => (profile ? state.actions.keys[profile]?.[key]?.isOpen : null) ?? false);
  const dispatch = useAppDispatch();
  const setOpen = useCallback((next: boolean) => {
    if (profile) dispatch(setActionOpen({ key, isOpen: next, profile }));
  }, [dispatch, key, profile]);
  return [isOpen, setOpen];
};
