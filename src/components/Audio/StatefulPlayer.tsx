"use client";

import { useState, useMemo, useCallback, useRef, useEffect } from "react";

import audioLayoutStyles from "./assets/styles/thorium-web.audio.app.module.css";
import audioStyles from "./assets/styles/thorium-web.audioPlayer.module.css";


import { ThPluginProvider } from "../Plugins/PluginProvider";
import { NavigatorProvider } from "@/core/Navigator";

import { Locator, Publication } from "@readium/shared";
import { ContextMenuEvent, SuspiciousActivityEvent } from "@readium/navigator-html-injectables";
import { fromActionPeripheralType, fromDockingPeripheralType } from "@/helpers/peripherals";
import { AudioNavigatorListeners, KeyboardPeripheralEventData } from "@readium/navigator";
import { PositionStorage } from "../Reader/StatefulReaderWrapper";
import { ThAudioPlayerComponent } from "@/preferences/models";

import { StatefulDockingWrapper } from "../Docking/StatefulDockingWrapper";
import { StatefulPlayerHeader } from "./StatefulPlayerHeader";

import { StatefulAudioCover } from "./StatefulAudioCover";
import { StatefulAudioMetadata } from "./StatefulAudioMetadata";
import { StatefulAudioPlaybackControls } from "./controls/StatefulAudioPlaybackControls";
import { StatefulAudioMediaActions } from "./actions/StatefulAudioMediaActions";
import { StatefulAudioProgressBar } from "./controls/StatefulAudioProgressBar";
import { useReaderNavigation } from "../Reader/ReaderNavigationContext";
import { withAudioAlternate } from "./withAudioAlternate";
import { AudioPage } from "./Page/AudioPage";
import type { AudioPagePalette } from "./Page/audioPalette";

import { useAudioPreferences } from "@/preferences/hooks/useAudioPreferences";
import { useAudioNavigator } from "@/core/Hooks/Audio/useAudioNavigator";
import { useAudioStatelessCache } from "./Hooks/useAudioStatelessCache";
import { useI18n } from "@/i18n/useI18n";
import { resolveAudioContentProtectionConfig } from "@/preferences/models/protection";
import { usePositionStorage } from "@/hooks/usePositionStorage";
import { useDocumentTitle } from "@/core/Hooks/useDocumentTitle";
import { useAudioPlayerInit } from "./Hooks/useAudioPlayerInit";
import { useAudioKeyboardPeripherals } from "./Hooks/useAudioKeyboardPeripherals";
import { useFocusedDockableKey } from "../Docking/hooks/useFocusedDockableKey";

import { useAppSelector, useAppDispatch } from "@/lib/hooks";
import {
  setLoading
} from "@/lib/readerReducer";
import { toggleActionOpen, dockAction } from "@/lib/actionsReducer";
import { ThDockingKeys } from "@/preferences/models";
import {
  setAudioBoundaries,
} from "@/lib/publicationReducer";
import { useTocTreeBuilder } from "@/core/Hooks/useTocTreeBuilder";
import { useTimelineAdjacency } from "@/core/Hooks/useTimelineAdjacency";
import { useTocEntryTracking } from "@/components/Actions/Toc/useTocEntryTracking";
import { isWebKit } from "@/helpers/browser";
import { TimelineItem } from "@readium/shared";
import { 
  setStatus,
  setSeeking,
  setStalled,
  setTrackReady,
  setSleepTimerOnTrackEnd,
  setSleepTimerOnFragmentEnd,
  setRemotePlaybackState,
  setSeekableRanges
} from "@/lib/playerReducer";

import { createAudioDefaultPlugin } from "../Plugins/helpers/createAudioDefaultPlugin";
import debounce from "debounce";

export interface StatefulPlayerProps {
  publication: Publication;
  localDataKey: string | null;
  plugins?: any[];
  positionStorage?: PositionStorage;
  coverUrl?: string;
  containerRefSetter?: (el: Element | null) => void;
  /** Shows the audiobook page in these colors instead of the classic player. */
  page?: { palette: AudioPagePalette; hasGlow: boolean };
}

export const StatefulPlayer = ({
  publication,
  localDataKey,
  plugins,
  positionStorage,
  coverUrl,
  containerRefSetter,
  page
}: StatefulPlayerProps) => {
  // Readium chooses its sources when constructing the navigator. Only recreate
  // it on an explicit retry, keeping any earlier replacements for other tracks.
  const [attempt, setAttempt] = useState(() => ({
    id: 0, publication, locator: null as Locator | null, replaced: new Set<string>(),
  }));
  const retry = useCallback((locator: Locator, alternate?: { href: string; type: string }) => {
    setAttempt(previous => ({
      id: previous.id + 1,
      locator,
      publication: alternate ? withAudioAlternate(previous.publication, locator.href, alternate) : previous.publication,
      replaced: alternate ? new Set(previous.replaced).add(locator.href) : previous.replaced,
    }));
  }, []);
  const readerPlugins = useMemo(
    () => plugins && plugins.length > 0 ? plugins : [createAudioDefaultPlugin()],
    [plugins],
  );

  return (
    <ThPluginProvider plugins={readerPlugins}>
      <StatefulPlayerInner
        key={ attempt.id }
        retry={ retry }
        resume={ attempt.locator }
        replaced={ attempt.replaced }
        publication={ attempt.id ? attempt.publication : publication }
        localDataKey={ localDataKey }
        positionStorage={ positionStorage }
        coverUrl={ coverUrl }
        containerRefSetter={ containerRefSetter }
        page={ page }
      />
    </ThPluginProvider>
  );
};

type PlayerAttemptProps = Omit<StatefulPlayerProps, "plugins"> & {
  resume: Locator | null;
  replaced: Set<string>;
  retry: (locator: Locator, alternate?: { href: string; type: string }) => void;
};

const StatefulPlayerInner = ({ publication, localDataKey, positionStorage, coverUrl, containerRefSetter, page, resume, replaced, retry }: PlayerAttemptProps) => {
  const { audioPage } = useReaderNavigation();
  const [failure, setFailure] = useState<{ error: unknown; locator: Locator } | null>(null);
  const retryTrack = useCallback((alternate?: { href: string; type: string }) => {
    if (failure) retry(failure.locator, alternate);
  }, [failure, retry]);
  const { preferences } = useAudioPreferences();
  const { t } = useI18n();
  const profile = useAppSelector(state => state.reader.profile);
  const keyboardPeripherals = useAudioKeyboardPeripherals();
  const effectiveCoverUrl = useMemo(
    () => coverUrl ?? publication?.getCover()?.toURL(publication.baseURL),
    [coverUrl, publication]
  );

  const wrapperRef = useRef<HTMLElement>(null);
  const coverSectionRef = useRef<HTMLElement>(null);
  const compactMinHeight = useRef<number>(0);
  const [isExpanded, setIsExpanded] = useState(false);

  const sleepOnTrackEnd = useAppSelector(state => state.player.sleepTimer.onTrackEnd);
  const sleepOnFragmentEnd = useAppSelector(state => state.player.sleepTimer.onFragmentEnd);
  const adjacentTimelineItems = useAppSelector(state => state.publication.adjacentTimelineItems);
  const volume = useAppSelector(state => state.audioSettings.volume);
  const playbackRate = useAppSelector(state => state.audioSettings.playbackRate);
  const preservePitch = useAppSelector(state => state.audioSettings.preservePitch);
  const skipBackwardInterval = useAppSelector(state => state.audioSettings.skipBackwardInterval);
  const skipForwardInterval = useAppSelector(state => state.audioSettings.skipForwardInterval);
  const skipInterval = useAppSelector(state => state.audioSettings.skipInterval);
  const pollInterval = useAppSelector(state => state.audioSettings.pollInterval);
  const autoPlay = useAppSelector(state => state.audioSettings.autoPlay);
  const enableMediaSession = useAppSelector(state => state.audioSettings.enableMediaSession);

  const cache = useAudioStatelessCache(
    volume,
    playbackRate,
    preservePitch,
    skipBackwardInterval,
    skipForwardInterval,
    skipInterval,
    pollInterval,
    autoPlay,
    enableMediaSession,
    sleepOnTrackEnd,
    sleepOnFragmentEnd,
    adjacentTimelineItems
  );

  const dispatch = useAppDispatch();
  const getFocusedDockableKey = useFocusedDockableKey();

  const audioNavigator = useAudioNavigator();
  const { canGoBackward, canGoForward, isTrackStart, isTrackEnd, submitPreferences, pause, isPlaying, timeline: getNavigatorTimeline } = audioNavigator;

  const { setLocalData, getLocalData } = usePositionStorage(localDataKey, positionStorage);

  const documentTitle = publication?.metadata?.title?.getTranslation("en");
  useDocumentTitle(documentTitle);

  const tocTree = useAppSelector(state => state.publication.toc?.tree);

  const { updateAdjacentItems, clearAdjacentItems } = useTimelineAdjacency(getNavigatorTimeline);
  const { updateCurrentTocEntry, clearCurrentTocEntry } = useTocEntryTracking(getNavigatorTimeline, tocTree);

  // Callback to handle timeline navigation state updates
  const handleTimelineNavigation = useCallback((item: TimelineItem) => {
    updateAdjacentItems(item);
    updateCurrentTocEntry(item);
  }, [updateAdjacentItems, updateCurrentTocEntry]);

  // Callback to check if affordance is timeline or toc (fragment-based)
  const isFragmentAffordance = useCallback((affordance: string) => {
    return affordance === "timeline" || affordance === "toc";
  }, []);

  // Callback to handle sleep timer endOfFragment logic
  const handleSleepTimerEndOfFragment = useCallback((isTransitionToNext: boolean) => {
    if (!cache.current.sleepTimerOnFragmentEnd || !isTransitionToNext) return;
    
    const nextAffordance = preferences.affordances.next;
    if (isFragmentAffordance(nextAffordance)) {
      pause();
      dispatch(setSleepTimerOnFragmentEnd(false));
    }
  }, [cache, preferences.affordances.next, isFragmentAffordance, pause, dispatch]);

  // Callback to handle continuous play logic
  const handleContinuousPlay = useCallback((isTransitionToNext: boolean) => {
    if (!cache.current.settings.autoPlay && isTransitionToNext) {
      if (isFragmentAffordance(preferences.affordances.next)) {
        pause();
      }
    }
  }, [cache, preferences.affordances.next, isFragmentAffordance, pause]);

  const listeners: AudioNavigatorListeners = useMemo(() => ({
    timelineItemChanged: (item: TimelineItem | undefined) => {
      if (!item) {
        clearCurrentTocEntry();
        clearAdjacentItems();
        return;
      }

      // Capture the previous "next" item from cache BEFORE handleTimelineNavigation updates Redux state
      const previousNextItem = cache.current.adjacentTimelineItems.next;
      const currentItemHref = getNavigatorTimeline()?.linkFor(item)?.href ?? "";

      // Update TOC entry and adjacent items (this updates Redux state)
      handleTimelineNavigation(item);

      // Check if we're transitioning to the next fragment by comparing current item href with previous next item href
      const isTransitionToNext = previousNextItem !== null &&
        previousNextItem.href === currentItemHref;

      handleSleepTimerEndOfFragment(isTransitionToNext);
      handleContinuousPlay(isTransitionToNext);
    },
    positionChanged: (locator) => {
      setLocalData(locator);

      // A single M4B has no adjacent tracks even halfway through playback.
      dispatch(setAudioBoundaries({
        previous: canGoBackward(), next: canGoForward(),
        trackStart: isTrackStart(), trackEnd: isTrackEnd(),
      }));
    },
    trackLoaded: () => {
      setFailure(null);
      dispatch(setTrackReady(true));
      dispatch(setStalled(false));
      dispatch(setStatus(isPlaying() ? "playing" : "paused"));
    },
    trackEnded: () => {
      if (cache.current.sleepTimerOnTrackEnd) {
        submitPreferences({ autoPlay: false });
      }
      if (cache.current.sleepTimerOnFragmentEnd) {
        submitPreferences({ autoPlay: false });
        dispatch(setSleepTimerOnFragmentEnd(false));
      }
    },
    metadataLoaded: () => {},
    play: () => {
      setFailure(null);
      if (cache.current.sleepTimerOnTrackEnd) {
        submitPreferences({ autoPlay: cache.current.settings.autoPlay });
        dispatch(setSleepTimerOnTrackEnd(false));
      }
      dispatch(setStatus("playing"));
    },
    pause: () => {
      dispatch(setStatus("paused"));
    },
    stalled: (isStalled) => {
      dispatch(setStalled(isStalled));
    },
    seeking: (isSeeking) => {
      dispatch(setSeeking(isSeeking));
    },
    seekable: (timeRanges) => {
      const ranges = [];
      for (let i = 0; i < timeRanges.length; i++) {
        ranges.push({ start: timeRanges.start(i), end: timeRanges.end(i) });
      }
      dispatch(setSeekableRanges(ranges));
    },
    error: (error, locator) => {
      if (error?.name === "AbortError" || error?.code === 1) return;
      if (!audioPage?.renderPlaybackError) console.error("[AudioNavigator] playback error", error, locator);
      // A rejected play() often follows a more informative media error.
      setFailure(previous => previous?.locator.href === locator.href && error?.name === "NotSupportedError"
        ? previous : { error, locator });
      dispatch(setStalled(false));
      dispatch(setStatus("paused"));
    },
    remotePlaybackStateChanged: (state) => {
      if (isWebKit) return;
      dispatch(setRemotePlaybackState(state));
    },
    contentProtection: (_type: string, _detail: SuspiciousActivityEvent) => {},
    peripheral: (data: KeyboardPeripheralEventData) => {
      const actionKey = fromActionPeripheralType(data.type);

      if (actionKey && profile) {
        dispatch(toggleActionOpen({ key: actionKey, profile }));
        return;
      }

      const dockingKey = fromDockingPeripheralType(data.type);

      if (dockingKey && profile) {
        const actionKey = getFocusedDockableKey(dockingKey as ThDockingKeys);
        if (actionKey) {
          dispatch(dockAction({ key: actionKey, dockingKey: dockingKey as ThDockingKeys, profile }));
        }
      }
    },
    contextMenu: (_data: ContextMenuEvent) => {}
  }), [audioPage?.renderPlaybackError, setLocalData, canGoBackward, canGoForward, isTrackStart, isTrackEnd, isPlaying, dispatch, cache, submitPreferences, getNavigatorTimeline, handleTimelineNavigation, clearCurrentTocEntry, clearAdjacentItems, handleSleepTimerEndOfFragment, handleContinuousPlay, profile, getFocusedDockableKey]);

  // getLocalData() returns a plain JSON.parse()'d object on cold load (not yet a real
  // Locator instance) — the navigator calls Timeline.locate() on this at startup, which
  // needs real prototype methods (.time(), etc.), so deserialize it here at the point of use.
  const initialPosition = useMemo(() => {
    const stored = getLocalData();
    return stored ? (Locator.deserialize(stored) ?? null) : null;
  }, [getLocalData]);

  const { navigatorReady } = useAudioPlayerInit({
    publication,
    initialPosition: resume ?? initialPosition,
    listeners,
    preferences,
    cache,
    contentProtectionConfig: resolveAudioContentProtectionConfig(preferences.contentProtection, t),
    keyboardPeripherals,
    onNavigatorLoaded: () => dispatch(setLoading(false)),
  });

  useTocTreeBuilder(publication, navigatorReady, getNavigatorTimeline);

  const { compact, expanded } = preferences.theming.layout;

  const renderPlayerComponent = useCallback((component: ThAudioPlayerComponent) => {
    switch (component) {
      case ThAudioPlayerComponent.cover:
        return <StatefulAudioCover key={ component } ref={ coverSectionRef } coverUrl={ effectiveCoverUrl } title={ publication?.metadata?.title?.getTranslation("en") } />;
      case ThAudioPlayerComponent.metadata:
        return publication ? <StatefulAudioMetadata key={ component } publication={ publication } /> : null;
      case ThAudioPlayerComponent.playbackControls:
        return <StatefulAudioPlaybackControls key={ component } />;
      case ThAudioPlayerComponent.progressBar:
        return <StatefulAudioProgressBar key={ component } />;
      case ThAudioPlayerComponent.mediaActions:
        return <StatefulAudioMediaActions key={ component } />;
    }
  }, [effectiveCoverUrl, publication]);

  const renderCompactComponents = useCallback(() => {
    const coverIdx = compact.order.indexOf(ThAudioPlayerComponent.cover);
    const metaIdx = compact.order.indexOf(ThAudioPlayerComponent.metadata);
    const adjacent = coverIdx !== -1 && metaIdx !== -1 && Math.abs(coverIdx - metaIdx) === 1;

    if (!adjacent) {
      return compact.order.map(renderPlayerComponent);
    }

    const groupStart = Math.min(coverIdx, metaIdx);
    const nodes: React.ReactNode[] = [];
    for (let i = 0; i < compact.order.length; i++) {
      if (i === groupStart) {
        nodes.push(
          <div key="cover-metadata-group" className={ audioStyles.coverMetadataGroup }>
            { renderPlayerComponent(compact.order[i]) }
            { renderPlayerComponent(compact.order[i + 1]) }
          </div>
        );
        i++;
      } else {
        nodes.push(renderPlayerComponent(compact.order[i]));
      }
    }
    return nodes;
  }, [compact.order, renderPlayerComponent]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const check = debounce(() => {
      if (!isExpanded) {
        const overflow = el.scrollHeight - el.clientHeight;
        if (overflow > 0) {
          const coverEl = coverSectionRef.current;
          if (coverEl) {
            const minHeight = parseFloat(getComputedStyle(coverEl).minHeight) || 0;
            const newMaxHeight = coverEl.clientHeight - overflow;
            if (newMaxHeight >= minHeight) {
              el.style.setProperty("--th-layout-constraints-cover", `${ newMaxHeight }px`);
              return;
            }
          }
          el.style.removeProperty("--th-layout-constraints-cover");
          compactMinHeight.current = el.scrollHeight;
          setIsExpanded(true);
        } else {
          el.style.removeProperty("--th-layout-constraints-cover");
        }
      } else {
        if (el.clientHeight > compactMinHeight.current) {
          setIsExpanded(false);
        }
      }
    }, 100);

    const observer = new ResizeObserver(check);

    observer.observe(el);
    return () => {
      check.clear();
      observer.disconnect();
    };
  }, [isExpanded]);

  if (page) {
    return (
      <NavigatorProvider mediaNavigator={ audioNavigator } publication={ publication }>
        <main className={ audioLayoutStyles.main }>
          <AudioPage
            publication={ publication }
            coverUrl={ coverUrl }
            playbackError={ failure && audioPage?.renderPlaybackError?.({
              error: failure.error,
              href: failure.locator.href,
              usingAlternate: replaced.has(failure.locator.href),
              retry: retryTrack,
            }) }
            palette={ page.palette }
            hasGlow={ page.hasGlow }
            containerRef={ containerRefSetter }
          />
        </main>
      </NavigatorProvider>
    );
  }

  return (
    <>
    <NavigatorProvider mediaNavigator={ audioNavigator } publication={ publication }>
      <main className={ audioLayoutStyles.main }>
        <StatefulDockingWrapper>
          <div ref={ containerRefSetter } className={ audioLayoutStyles.shell }>
            <StatefulPlayerHeader
              actionKeys={ preferences.actions.secondary.displayOrder as string[] }
              actionsOrder={ preferences.actions.secondary.displayOrder as string[] }
            />

            <article
              ref={ wrapperRef }
              className={ isExpanded ? audioStyles.audioPlayerWrapperExpanded : audioStyles.audioPlayerWrapper }
            >
              { isExpanded ? (
                <>
                  <div className={ audioStyles.audioPlayerExpandedStart }>
                    { expanded.start.map(renderPlayerComponent) }
                  </div>
                  <div className={ audioStyles.audioPlayerExpandedEnd }>
                    { expanded.end.map(renderPlayerComponent) }
                  </div>
                </>
              ) : renderCompactComponents() }
            </article>
          </div>
        </StatefulDockingWrapper>
      </main>
    </NavigatorProvider>
    </>
  );
};
