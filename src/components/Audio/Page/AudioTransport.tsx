"use client";

import { useCallback, useMemo, useState } from "react";
import classNames from "classnames";

import styles from "./assets/styles/thorium-web.audioPage.module.css";

import { ThAudioProgress } from "@/core/Components/Audio/ThAudioProgress";
import { useNavigator } from "@/core/Navigator";
import { useI18n } from "@/i18n/useI18n";
import { useAppSelector } from "@/lib/hooks";

import { chapterIndexAt, formatTimeLeft, progressWindow } from "../controls/progressScope";
import { formatClock, useAudioClock } from "./audioClock";
import { ChevronRightIcon, ForwardIcon, NextIcon, PauseIcon, PlayIcon, PreviousIcon, RewindIcon } from "./icons";
import { PageButton } from "./PageButton";
import { useAudioPage } from "./pageContext";

/** The link that undoes a jump. Times match the bar when it is the same chapter. */
export const UndoLink = ({ className }: { className?: string }) => {
  const { t } = useI18n();
  const { undo, goBack, clock, scope } = useAudioPage();
  const rate = useAppSelector(state => state.audioSettings.playbackRate) || 1;
  const chapterStart = useAudioClock(clock, ({ chapters, chapterIndex }) => {
    if (undo === null || scope === "book") return 0;
    return chapterIndexAt(chapters, undo) === chapterIndex ? chapters[chapterIndex]?.start ?? 0 : 0;
  });
  if (undo === null) return null;
  return (
    <button type="button" className={ classNames(styles.undo, className) } onClick={ goBack }>
      { t("audio.page.goBackTo", { time: formatClock((undo - chapterStart) / rate) }) }
    </button>
  );
};

/** The bar and its times. `edge` draws the bar alone, along the top of the small player. */
export const AudioPageProgress = ({ edge = false }: { edge?: boolean }) => {
  const { t } = useI18n();
  const { clock, rows, hasChapters, scope, undo, seek, isReady } = useAudioPage();
  const { chapters, position, total } = useAudioClock(clock, snapshot => snapshot);
  const rate = useAppSelector(state => state.audioSettings.playbackRate) || 1;
  const [hoverLabel, setHoverLabel] = useState<string>();

  const bar = progressWindow(scope, chapters, position, total);
  const span = Math.max(0, bar.end - bar.start);

  const onSeek = useCallback((value: number) => seek(bar.start + value), [bar.start, seek]);
  const onHover = useCallback((progression: number | null) => {
    if (progression === null) return setHoverLabel(undefined);
    const at = bar.start + progression * span;
    const time = formatClock((scope === "book" ? at : at - bar.start) / rate);
    const chapter = scope === "book" && hasChapters ? rows[chapterIndexAt(chapters, at)]?.title : undefined;
    setHoverLabel(chapter ? `${ time }  ${ chapter }` : time);
  }, [bar.start, span, scope, rate, hasChapters, rows, chapters]);

  const middle = undo !== null
    ? <UndoLink />
    : scope === "book"
      ? total > 0 ? `${ Math.floor((position / total) * 100) }%` : undefined
      : total > 0 ? t("audio.page.bookLeft", { time: formatTimeLeft((total - position) / rate) }) : undefined;

  const compounds = useMemo(() => ({
    wrapper: { className: classNames(styles.progress, edge && styles.edge) },
    slider: { className: styles.slider, "aria-label": t("audio.player.progress") },
    track: { className: styles.track },
    played: { className: styles.played },
    thumb: { className: styles.thumb },
    elapsedTime: { className: styles.time },
    summary: { className: styles.middle },
    remainingTime: { className: classNames(styles.time, styles.remaining) },
    tooltip: { className: styles.hoverTime, offset: 0 },
  }), [edge, t]);

  return (
    <ThAudioProgress
      currentTime={ Math.max(0, Math.min(span, position - bar.start)) }
      duration={ span }
      playbackRate={ rate }
      onSeek={ onSeek }
      isDisabled={ !isReady }
      hoverLabel={ edge ? undefined : hoverLabel }
      onHoverProgression={ edge ? undefined : onHover }
      summary={ edge ? undefined : middle }
      compounds={ compounds }
    />
  );
};

/** The chapter playing now, which also opens the chapters. */
export const ChapterLine = ({ isOpen, onPress }: { isOpen: boolean; onPress: () => void }) => {
  const { t } = useI18n();
  const { clock, rows, hasChapters } = useAudioPage();
  const index = useAudioClock(clock, snapshot => snapshot.chapterIndex);
  if (!hasChapters) return null;
  const current = Math.max(0, index);
  return (
    <button type="button" className={ styles.chapterLine } aria-expanded={ isOpen } onClick={ onPress }>
      <b>{ rows[current]?.title }</b>
      <ChevronRightIcon />
      <span className={ styles.chapterCount }>
        { t("audio.page.position", { current: current + 1, total: rows.length }) }
      </span>
    </button>
  );
};

const SkipButton = ({ direction, className }: { direction: "backward" | "forward"; className?: string }) => {
  const { t } = useI18n();
  const { isReady } = useAudioPage();
  const { skipBackward, skipForward } = useNavigator().media;
  const back = direction === "backward";
  const seconds = useAppSelector(state => back ? state.audioSettings.skipBackwardInterval : state.audioSettings.skipForwardInterval);
  return (
    <PageButton
      label={ t(back ? "audio.page.skipBack" : "audio.page.skipForward", { seconds }) }
      onPress={ back ? skipBackward : skipForward }
      isDisabled={ !isReady }
      tooltipPlacement="top"
      className={ classNames(styles.skip, className) }
    >
      { back ? <RewindIcon /> : <ForwardIcon /> }
      <b aria-hidden="true">{ seconds }</b>
    </PageButton>
  );
};

const PlayButton = () => {
  const { t } = useI18n();
  const { toggle, isReady } = useAudioPage();
  const isPlaying = useAppSelector(state => state.player.status === "playing");
  const isStalled = useAppSelector(state => state.player.isStalled);
  return (
    <PageButton
      label={ t(isPlaying ? "reader.playback.actions.pause" : "reader.playback.actions.play") }
      onPress={ toggle }
      isDisabled={ !isReady }
      tooltipPlacement="top"
      className={ classNames(styles.play, (!isReady || isStalled) && styles.waiting) }
    >
      { isPlaying ? <PauseIcon /> : <PlayIcon /> }
    </PageButton>
  );
};

/** Back, play and forward, with the chapter steps on the full player. */
export const AudioPageControls = ({ compact = false }: { compact?: boolean }) => {
  const { t } = useI18n();
  const { hasChapters, step, isReady, clock, rows } = useAudioPage();
  const isLast = useAudioClock(clock, snapshot => snapshot.chapterIndex >= rows.length - 1);
  const withSteps = hasChapters && !compact;
  return (
    <div
      role="group"
      aria-label={ t("audio.player.controls") }
      dir="ltr"
      className={ classNames(styles.transport, !withSteps && styles.transportShort, compact && styles.transportSmall) }
    >
      { withSteps ? (
        <PageButton label={ t("audio.page.previousChapter") } onPress={ () => step(-1) } isDisabled={ !isReady } tooltipPlacement="top" className={ styles.step }>
          <PreviousIcon />
        </PageButton>
      ) : null }
      <SkipButton direction="backward" />
      <PlayButton />
      <SkipButton direction="forward" />
      { withSteps ? (
        <PageButton label={ t("audio.page.nextChapter") } onPress={ () => step(1) } isDisabled={ !isReady || isLast } tooltipPlacement="top" className={ styles.step }>
          <NextIcon />
        </PageButton>
      ) : null }
    </div>
  );
};
