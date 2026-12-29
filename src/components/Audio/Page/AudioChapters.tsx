"use client";

import { memo, useCallback, useLayoutEffect, useMemo, useRef } from "react";

import styles from "./assets/styles/thorium-web.audioPage.module.css";

import { useI18n } from "@/i18n/useI18n";
import { useAppSelector } from "@/lib/hooks";

import { formatTimeLeft } from "../controls/progressScope";
import { useReaderNavigation } from "../../Reader/ReaderNavigationContext";
import { useAudioClock, type AudioChapterRow } from "./audioClock";
import { BookmarkIcon } from "./icons";
import { markedChapters } from "./markedChapters";
import { useAudioPage } from "./pageContext";

/** Chapters holding a saved place. A bookmark's href may be absolute or relative. */
const useMarkedChapters = () => {
  const { clock } = useAudioPage();
  const bookmarks = useReaderNavigation().audioPage?.bookmarks;
  const book = useAudioClock(clock, snapshot => snapshot.book);
  const chapters = useAudioClock(clock, snapshot => snapshot.chapters);
  return useMemo(() => markedChapters(book, chapters, bookmarks), [bookmarks, book, chapters]);
};

const Playing = () => <span className={ styles.playing } aria-hidden="true"><i /><i /><i /></span>;

const ChapterLeft = () => {
  const { t } = useI18n();
  const { clock } = useAudioPage();
  const rate = useAppSelector(state => state.audioSettings.playbackRate) || 1;
  const left = useAudioClock(clock, ({ chapters, chapterIndex, position, total }) =>
    formatTimeLeft(((chapters[chapterIndex + 1]?.start ?? total) - position) / rate));
  return t("audio.page.timeLeft", { time: left });
};

const Chapter = memo(({ row, index, state, isMarked, onPick }: {
  row: AudioChapterRow; index: number; state: "done" | "current" | "ahead"; isMarked: boolean; onPick: (index: number) => void;
}) => {
  const { t } = useI18n();
  return (
    <li>
      <button type="button" className={ styles.row } data-state={ state } aria-current={ state === "current" || undefined } onClick={ () => onPick(index) }>
        <span className={ styles.number }>{ state === "current" ? <Playing /> : row.number }</span>
        <span className={ styles.rowTitle }>{ row.title }</span>
        <span className={ styles.detail }>
          { isMarked ? <BookmarkIcon role="img" aria-hidden={ false } aria-label={ t("audio.page.hasBookmark") } /> : null }
          { state === "current" ? <ChapterLeft /> : formatTimeLeft(row.duration) }
        </span>
      </button>
    </li>
  );
});
Chapter.displayName = "Chapter";

export const AudioChapters = ({ query }: { query: string }) => {
  const { t } = useI18n();
  const { clock, rows, goToChapter } = useAudioPage();
  const current = useAudioClock(clock, snapshot => snapshot.chapterIndex);
  const marked = useMarkedChapters();
  const listRef = useRef<HTMLOListElement>(null);
  const onPick = useCallback((index: number) => goToChapter(index), [goToChapter]);

  // Opens on the chapter playing now, a third of the way down.
  useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>("[aria-current]");
    if (list && row) list.scrollTop = row.offsetTop - list.clientHeight * 0.3;
  }, []);

  const wanted = query.trim().toLocaleLowerCase();
  const shown = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row, index }) => !wanted || `${ row.title } ${ row.number ?? index + 1 }`.toLocaleLowerCase().includes(wanted));

  return (
    <ol ref={ listRef } className={ styles.list } data-numbered={ rows.some(row => row.number !== undefined) || undefined }>
      { shown.map(({ row, index }) => (
        <Chapter
          key={ index }
          row={ row }
          index={ index }
          state={ index === current ? "current" : index < current ? "done" : "ahead" }
          isMarked={ marked.has(index) }
          onPick={ onPick }
        />
      )) }
      { shown.length === 0 ? <li className={ styles.empty }>{ t("audio.page.noChapter") }</li> : null }
    </ol>
  );
};
