"use client";

import { useCallback, useRef, useState } from "react";
import { Slider, SliderThumb, SliderTrack } from "react-aria-components";
import classNames from "classnames";

import styles from "./assets/styles/thorium-web.audioPage.module.css";

import { isIOSish } from "@/core/Helpers/getPlatform";
import { useNavigator } from "@/core/Navigator";
import { useI18n } from "@/i18n/useI18n";
import { useAppDispatch, useAppSelector } from "@/lib/hooks";
import { setPlaybackRate, setVolume } from "@/lib/audioSettingsReducer";
import { setSleepTimerOnFragmentEnd, setSleepTimerOnTrackEnd, setSleepTimerRemainingSeconds } from "@/lib/playerReducer";
import { ThAudioActionKeys, ThAudioKeys, ThSettingsTimerVariant } from "@/preferences/models";
import { useAudioPreferences } from "@/preferences/hooks/useAudioPreferences";

import { chapterEndAt, formatTimeLeft } from "../controls/progressScope";
import { useReaderNavigation } from "../../Reader/ReaderNavigationContext";
import { formatClock, useAudioClock } from "./audioClock";
import { BookmarkPlusIcon, MinusIcon, MoonIcon, MutedIcon, PlusIcon, VolumeIcon } from "./icons";
import { PageButton, PagePopover, type PagePopoverProps } from "./PageButton";
import { useActionOpen, useAudioPage } from "./pageContext";

type Anchored = Pick<PagePopoverProps, "anchorRef">;

const Choice = ({ isSelected, onPick, children, detail }: {
  isSelected: boolean; onPick: () => void; children: React.ReactNode; detail?: React.ReactNode;
}) => (
  <button type="button" className={ styles.choice } aria-pressed={ isSelected } onClick={ onPick }>
    <span>{ children }</span>
    { detail ? <span className={ styles.detail }>{ detail }</span> : null }
  </button>
);

const SpeedTool = ({ anchorRef }: Anchored) => {
  const { t } = useI18n();
  const { clock } = useAudioPage();
  const [isOpen, setOpen] = useActionOpen(ThAudioActionKeys.playbackRate);
  const { preferences } = useAudioPreferences();
  const { submitPreferences, getSetting } = useNavigator().media;
  const dispatch = useAppDispatch();
  const rate = useAppSelector(state => state.audioSettings.playbackRate);
  // The minute the menu was opened is close enough for "time left".
  const left = useAudioClock(clock, ({ total, position }) => isOpen ? Math.floor((total - position) / 60) * 60 : 0);

  const { range, step = 0.05, presets = [] } = preferences.settings.keys[ThAudioKeys.playbackRate];
  const change = useCallback(async (value: number) => {
    const next = Math.min(Math.max(...range), Math.max(Math.min(...range), Math.round(value * 100) / 100));
    await submitPreferences({ playbackRate: next });
    dispatch(setPlaybackRate(getSetting("playbackRate")));
  }, [range, submitPreferences, getSetting, dispatch]);

  return (
    <PagePopover
      label={ t("audio.page.speed") }
      icon={ <b className={ styles.value }>{ rate }×</b> }
      isOpen={ isOpen }
      onOpenChange={ setOpen }
      anchorRef={ anchorRef }
      buttonClassName={ styles.tool }
    >
      { presets.map(preset => (
        <Choice
          key={ preset }
          isSelected={ preset === rate }
          onPick={ () => { void change(preset); setOpen(false); } }
          detail={ left > 0 ? t("audio.page.timeLeft", { time: formatTimeLeft(left / preset) }) : null }
        >
          { preset }×
        </Choice>
      )) }
      <div className={ styles.stepper }>
        <PageButton label={ t("audio.page.slower") } onPress={ () => change(rate - step) } isDisabled={ rate <= Math.min(...range) }><MinusIcon /></PageButton>
        <output>{ rate.toFixed(2) }×</output>
        <PageButton label={ t("audio.page.faster") } onPress={ () => change(rate + step) } isDisabled={ rate >= Math.max(...range) }><PlusIcon /></PageButton>
      </div>
    </PagePopover>
  );
};

const SleepTool = ({ anchorRef }: Anchored) => {
  const { t } = useI18n();
  const { clock, hasChapters, sleepMinutes, setSleepMinutes } = useAudioPage();
  const [isOpen, setOpen] = useActionOpen(ThAudioActionKeys.sleepTimer);
  const { preferences } = useAudioPreferences();
  const dispatch = useAppDispatch();
  const rate = useAppSelector(state => state.audioSettings.playbackRate) || 1;
  const { remainingSeconds, onFragmentEnd, onTrackEnd } = useAppSelector(state => state.player.sleepTimer);
  const atEnd = onFragmentEnd || onTrackEnd;
  const chapterLeft = useAudioClock(clock, ({ chapters, position, total }) =>
    isOpen || atEnd ? Math.ceil((chapterEndAt({ chapters, total }, position) - position) / rate) : 0);

  const config = preferences.settings.keys[ThAudioKeys.sleepTimer];
  const presets = config.variant === ThSettingsTimerVariant.presetList ? config.presets : [5, 15, 30, 60, "endOfFragment" as const];

  const pick = (preset: (typeof presets)[number] | null) => {
    dispatch(setSleepTimerOnTrackEnd(preset === "endOfResource"));
    dispatch(setSleepTimerOnFragmentEnd(preset === "endOfFragment"));
    dispatch(setSleepTimerRemainingSeconds(typeof preset === "number" ? preset * 60 : null));
    setSleepMinutes(typeof preset === "number" ? preset : null);
    setOpen(false);
  };

  const isOn = remainingSeconds !== null || atEnd;
  return (
    <PagePopover
      label={ t("audio.page.sleep") }
      icon={ <>
        <MoonIcon />
        { isOn ? <span className={ styles.countdown }>{ formatClock(remainingSeconds ?? chapterLeft) }</span> : null }
      </> }
      isOpen={ isOpen }
      onOpenChange={ setOpen }
      anchorRef={ anchorRef }
      buttonClassName={ classNames(styles.tool, isOn && styles.on) }
    >
      <Choice isSelected={ !isOn } onPick={ () => pick(null) }>{ t("audio.page.sleepOff") }</Choice>
      { presets.map(preset => {
        if (preset === "endOfResource") return null;
        if (preset === "endOfFragment") {
          return hasChapters ? (
            <Choice key={ preset } isSelected={ atEnd } onPick={ () => pick(preset) } detail={ formatTimeLeft(chapterLeft) }>
              { t("audio.page.sleepChapter") }
            </Choice>
          ) : null;
        }
        return (
          <Choice key={ preset } isSelected={ remainingSeconds !== null && sleepMinutes === preset } onPick={ () => pick(preset) }>
            { preset === 60 ? t("audio.page.sleepHour") : t("audio.page.sleepMinutes", { minutes: preset }) }
          </Choice>
        );
      }) }
    </PagePopover>
  );
};

const VolumeTool = ({ anchorRef }: Anchored) => {
  const { t } = useI18n();
  const [isOpen, setOpen] = useActionOpen(ThAudioActionKeys.volume);
  const { submitPreferences, getSetting } = useNavigator().media;
  const dispatch = useAppDispatch();
  const volume = useAppSelector(state => state.audioSettings.volume);
  const beforeMute = useRef(volume || 1);

  const change = useCallback(async (value: number) => {
    await submitPreferences({ volume: value });
    dispatch(setVolume(getSetting("volume")));
  }, [submitPreferences, getSetting, dispatch]);

  const toggleMute = () => {
    if (volume > 0) beforeMute.current = volume;
    void change(volume > 0 ? 0 : beforeMute.current);
  };

  const percent = Math.round(volume * 100);
  const Icon = volume > 0 ? VolumeIcon : MutedIcon;
  return (
    <PagePopover
      label={ t("audio.page.volume") }
      icon={ <Icon /> }
      isOpen={ isOpen }
      onOpenChange={ setOpen }
      anchorRef={ anchorRef }
      buttonClassName={ styles.tool }
      className={ styles.volume }
    >
      <PageButton label={ t(volume > 0 ? "audio.page.mute" : "audio.page.unmute") } onPress={ toggleMute }><Icon /></PageButton>
      <Slider aria-label={ t("audio.page.volume") } minValue={ 0 } maxValue={ 100 } step={ 5 } value={ percent } onChange={ value => change((value as number) / 100) } className={ styles.slider }>
        <SliderTrack className={ styles.track }>
          <div className={ styles.played } style={ { width: `${ percent }%` } } />
          <SliderThumb className={ styles.thumb } />
        </SliderTrack>
      </Slider>
      <output>{ percent }%</output>
    </PagePopover>
  );
};

/** Speed, sleep, volume and bookmark, under the play row. */
export const AudioTools = () => {
  const { t } = useI18n();
  const { isCompact, isReady } = useAudioPage();
  const { audioPage } = useReaderNavigation();
  const rowRef = useRef<HTMLDivElement>(null);
  // Phones set the volume with their own buttons, and iOS ignores the page's.
  const [hasVolume] = useState(() => !isIOSish() && !(typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches));
  const anchorRef = isCompact ? rowRef : undefined;
  return (
    <div ref={ rowRef } className={ styles.tools } role="group" aria-label={ t("audio.player.mediaControls") }>
      <SpeedTool anchorRef={ anchorRef } />
      <SleepTool anchorRef={ anchorRef } />
      { hasVolume ? <VolumeTool anchorRef={ anchorRef } /> : null }
      { audioPage?.onBookmark ? (
        <PageButton label={ t("audio.page.bookmark") } onPress={ audioPage.onBookmark } isDisabled={ !isReady } tooltipPlacement="top" className={ styles.tool }>
          <BookmarkPlusIcon />
        </PageButton>
      ) : null }
    </div>
  );
};
