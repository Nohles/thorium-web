"use client";

import { useState, useRef, useCallback, useMemo } from "react";

import readerStyles from "../assets/styles/thorium-web.reader.app.module.css";

import { StatefulReaderProps } from "../Reader/StatefulReaderWrapper";

import {
  ThLayoutUI,
  ThProgressionFormat,
  ThSpacingSettingsKeys,
  ThSettingsKeys,
  ThDockingKeys,
  ThActionsKeys
} from "@/preferences/models";


import { ThPluginProvider } from "../Plugins/PluginProvider";
import { NavigatorProvider } from "@/core/Navigator";

import {
  BasicTextSelection,
  ContextMenuEvent,
  FrameClickEvent,
  SuspiciousActivityEvent,
} from "@readium/navigator-html-injectables";
import { WebPubNavigatorListeners, IContentProtectionConfig } from "@readium/navigator";
import {
  Locator,
  Publication,
  TimelineItem
} from "@readium/shared";

import { StatefulDockingWrapper } from "../Docking/StatefulDockingWrapper";
import { StatefulReaderHeader } from "../StatefulReaderHeader";
import { StatefulReaderFooter } from "../StatefulReaderFooter";
import { PositionStorage } from "../Reader/StatefulReaderWrapper";

import { usePreferences } from "@/preferences/hooks/usePreferences";
import { useSettingsComponentStatus } from "@/components/Settings/hooks/useSettingsComponentStatus";
import { useWebPubNavigator } from "@/core/Hooks/WebPub";
import { useWebPubSettingsCache } from "@/core/Hooks/WebPub/useWebPubSettingsCache";
import { useWebPubReaderInit } from "./Hooks/useReaderInit";
import { useWebPubKeyboardPeripherals } from "./Hooks/useWebPubKeyboardPeripherals";
import { useFullscreen } from "@/core/Hooks/useFullscreen";
import { useI18n } from "@/i18n/useI18n";
import { usePublicationProgress } from "@/core/Hooks/usePublicationProgress";
import { useTimelineAdjacency } from "@/core/Hooks/useTimelineAdjacency";
import { useTocEntryTracking } from "@/components/Actions/Toc/useTocEntryTracking";
import { useTocTreeBuilder } from "@/core/Hooks/useTocTreeBuilder";
import { usePositionStorage } from "@/hooks/usePositionStorage";
import { useReaderDocumentTitle } from "@/hooks/useReaderDocumentTitle";
import { useSpacingPresets } from "../Settings/Spacing/hooks/useSpacingPresets";
import { useFonts } from "@/core/Hooks/fonts/useFonts";
import { useZoomCallbacks } from "@/components/Settings/hooks/useZoomCallbacks";
import { useFocusedDockableKey } from "../Docking/hooks/useFocusedDockableKey";

import { useAppSelector, useAppDispatch } from "@/lib/hooks";
import { 
  setLoading,
  setHovering, 
  toggleImmersive, 
  setFullscreen,
} from "@/lib/readerReducer";
import {
  setProgress,
  setPublicationStart,
  setPublicationEnd
} from "@/lib/publicationReducer";
import { toggleActionOpen, dockAction } from "@/lib/actionsReducer";

import classNames from "classnames";
import { createDefaultPlugin } from "../Plugins/helpers/createDefaultPlugin";
import { getReaderClassNames } from "../Helpers/getReaderClassNames";
import { resolveContentProtectionConfig } from "@/preferences/models/protection";
import { NavPeripheralType, fromActionPeripheralType, fromDockingPeripheralType } from "@/helpers/peripherals";
import {
  contextMenuToEvent,
  createSecondaryPointerGuard,
  readiumDecorationActivationToEvent,
  resolveDecorationActivation,
  textSelectionToEvent,
  type ReaderInteractionProps,
} from "../Reader/ReaderInteractions";
import { useReaderDecorations } from "../Reader/useReaderDecorations";
import { PublicationSearchProvider, useSearchMatchDecorations } from "../Actions/Search/PublicationSearchProvider";
import { SearchResultControls } from "../Actions/Search/SearchResultControls";
import {
  mergeReaderInteractions,
} from "../Reader/DictionaryReaderAdapter";

export const ExperimentalWebPubStatefulReader = ({
  publication,
  localDataKey,
  plugins,
  positionStorage,
  containerRefSetter,
  decorations,
  onTextSelected,
  onContextMenu,
  onDecorationActivated,
  dictionary,
}: StatefulReaderProps) => {
  const readerPlugins = useMemo(
    () => plugins && plugins.length > 0 ? plugins : [createDefaultPlugin()],
    [plugins],
  );

  const interactions = useMemo(
    () => mergeReaderInteractions(
      { decorations, onTextSelected, onContextMenu, onDecorationActivated },
      dictionary,
    ),
    [decorations, dictionary, onContextMenu, onDecorationActivated, onTextSelected],
  );

  return (
    <>
      <ThPluginProvider plugins={readerPlugins}>
        <PublicationSearchProvider publication={ publication }>
          <StatefulReaderInner publication={ publication } localDataKey={ localDataKey } positionStorage={ positionStorage } containerRefSetter={ containerRefSetter }
            interactions={ interactions }
          />
        </PublicationSearchProvider>
      </ThPluginProvider>
    </>
  );
};

const StatefulReaderInner = ({ publication, localDataKey, positionStorage, containerRefSetter, interactions }: { publication: Publication; localDataKey: string | null; positionStorage?: PositionStorage; containerRefSetter?: (el: Element | null) => void; interactions: ReaderInteractionProps }) => {
  const { preferences, getFontMetadata, getFontInjectables } = usePreferences();
  const { t } = useI18n();
  const { getEffectiveSpacingValue } = useSpacingPresets();
  const { injectFontResources, removeFontResources } = useFonts();

  // Check if font family component is being used
  const { isComponentUsed: isFontFamilyUsed } = useSettingsComponentStatus({
    settingsKey: ThSettingsKeys.fontFamily,
    publicationType: "webpub",
  });

  const container = useRef<HTMLDivElement>(null);

  const textAlign = useAppSelector(state => state.webPubSettings.textAlign);
  const fontFamily = useAppSelector(state => state.webPubSettings.fontFamily);
  const fontWeight = useAppSelector(state => state.webPubSettings.fontWeight);
  const hyphens = useAppSelector(state => state.webPubSettings.hyphens);
  const ligatures = useAppSelector(state => state.webPubSettings.ligatures);
  const noRuby = useAppSelector(state => state.webPubSettings.noRuby);
  const letterSpacing = getEffectiveSpacingValue(ThSpacingSettingsKeys.letterSpacing);
  const lineHeight = getEffectiveSpacingValue(ThSpacingSettingsKeys.lineHeight);
  const paragraphIndent = getEffectiveSpacingValue(ThSpacingSettingsKeys.paragraphIndent);
  const paragraphSpacing = getEffectiveSpacingValue(ThSpacingSettingsKeys.paragraphSpacing);
  const publisherStyles = useAppSelector(state => state.webPubSettings.publisherStyles);
  const textNormalization = useAppSelector(state => state.webPubSettings.textNormalization);
  const wordSpacing = getEffectiveSpacingValue(ThSpacingSettingsKeys.wordSpacing);
  const zoom = useAppSelector(state => state.webPubSettings.zoom);
  const fontLanguage = useAppSelector(state => state.publication.fontLanguage);
  const hasDisplayTransformability = useAppSelector(state => state.publication.hasDisplayTransformability);
  const isImmersive = useAppSelector(state => state.reader.isImmersive);
  const isHovering = useAppSelector(state => state.reader.isHovering);
  const breakpoint = useAppSelector(state => state.theming.breakpoint);
  const containerBreakpoint = useAppSelector(state => state.theming.containerBreakpoint);

  const cache = useWebPubSettingsCache(
    fontFamily,
    fontWeight,
    hyphens,
    letterSpacing,
    ligatures,
    lineHeight,
    noRuby,
    paragraphIndent,
    paragraphSpacing,
    publisherStyles,
    textAlign,
    textNormalization,
    wordSpacing,
    zoom
  );

  const layoutUI = preferences.theming.layout.ui?.webPub || ThLayoutUI.stacked;

  const dispatch = useAppDispatch();
  const getFocusedDockableKey = useFocusedDockableKey();
  const profile = useAppSelector(state => state.reader.profile);
  const keyboardPeripherals = useWebPubKeyboardPeripherals();

  const onFsChange = useCallback((isFullscreen: boolean) => {
    dispatch(setFullscreen(isFullscreen));
  }, [dispatch]);
  
  const { handleFullscreen } = useFullscreen(onFsChange);

  const webPubNavigator = useWebPubNavigator();
  const {
    currentPositions,
    currentLocator,
    canGoBackward,
    canGoForward,
    getCframes,
    getNavigatorInstance,
    timeline: getNavigatorTimeline
  } = webPubNavigator;

  const { setLocalData, getLocalData, localData } = usePositionStorage(localDataKey, positionStorage);

  const tocTree = useAppSelector(state => state.publication.toc?.tree);

  const [currentTimelineItem, setCurrentTimelineItem] = useState<TimelineItem | undefined>(undefined);

  const { updateAdjacentItems, clearAdjacentItems } = useTimelineAdjacency(getNavigatorTimeline);
  const { updateCurrentTocEntry, clearCurrentTocEntry } = useTocEntryTracking(getNavigatorTimeline, tocTree);

  const timeline = usePublicationProgress({
    publication: publication,
    getNavigatorTimeline,
    currentTimelineItem,
    currentLocation: localData,
    currentPositions: currentPositions() || [],
    positionsList: undefined,
    onChange: (progress) => {
      dispatch(setProgress(progress));
    }
  });

  useReaderDocumentTitle({
    title: timeline?.title,
    chapter: timeline?.progression?.currentChapter,
  });

  const toggleIsImmersive = useCallback(() => {
    // If tap/click in iframe, then header/footer no longer hoovering
    dispatch(setHovering(false));
    dispatch(toggleImmersive());
  }, [dispatch]);

  const { zoomIn, zoomOut } = useZoomCallbacks(webPubNavigator);

  const interactionRef = useRef(interactions);
  // Created once: it remembers right-clicks across renders.
  const [secondaryPointer] = useState(createSecondaryPointerGuard);
  interactionRef.current = interactions;

  const decorations = useSearchMatchDecorations(interactions.decorations);

  const mergeContentProtection = (
    config: IContentProtectionConfig | undefined,
    withContextMenu: boolean
  ): IContentProtectionConfig | undefined => {
    if (!withContextMenu) return config;
    return { ...config, disableContextMenu: true };
  };

  const listeners: WebPubNavigatorListeners = useMemo(() => ({
    frameLoaded: async function (_wnd: Window): Promise<void> {},
    // Position notifications already drive Reader progress/navigation state.
    viewportChanged: () => {},
    timelineItemChanged: function (item: TimelineItem | undefined): void {
      setCurrentTimelineItem(item);

      if (!item) {
        clearAdjacentItems();
        clearCurrentTocEntry();
        return;
      }

      updateAdjacentItems(item);
      updateCurrentTocEntry(item);
    },
    positionChanged: async function (locator: Locator): Promise<void> {
      secondaryPointer.watch(getCframes());
      setLocalData(locator);

      if (canGoBackward()) {
        dispatch(setPublicationStart(false));
      } else {
        dispatch(setPublicationStart(true));
      }

      if (canGoForward()) {
        dispatch(setPublicationEnd(false));
      } else {
        dispatch(setPublicationEnd(true));
      }
    },
    tap: function (_e: FrameClickEvent): boolean {
      const { decorations: currentDecorations, onDecorationActivated: activate } = interactionRef.current;
      if (activate && currentDecorations && !secondaryPointer.secondaryPressedRecently()) {
        const activation = resolveDecorationActivation(_e, container.current, currentDecorations, getCframes(), "tap");
        if (activation) {
          activate(activation);
          return true;
        }
      }
      toggleIsImmersive();
      return true;
    },
    click: function (_e: FrameClickEvent): boolean {
      const { decorations: currentDecorations, onDecorationActivated: activate } = interactionRef.current;
      if (activate && currentDecorations && !secondaryPointer.secondaryPressedRecently()) {
        const activation = resolveDecorationActivation(_e, container.current, currentDecorations, getCframes(), "click");
        if (activation) {
          activate(activation);
          return true;
        }
      }
      return false;
    },
    zoom: function (_scale: number): void { },
    scroll: function (_delta: number): void { },
    customEvent: function (_key: string, _data: unknown): void { },
    handleLocator: function (locator: Locator): boolean {
      const href = locator.href;

      if (
        href.startsWith("http://") ||
        href.startsWith("https://") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:")
      ) {
        if (confirm(`Open "${href}" ?`)) window.open(href, "_blank");
      } else {
        console.warn("Unhandled locator", locator);
      }
      return false;
    },
    textSelected: function (selection: BasicTextSelection): void {
      const { onTextSelected: handle } = interactionRef.current;
      if (handle) {
        const event = textSelectionToEvent(container.current, selection, currentLocator());
        if (event) handle(event);
      }
    },
    contentProtection: function (_type: string, _data: SuspiciousActivityEvent): void {},
    contextMenu: function (data: ContextMenuEvent): void {
      const { onContextMenu: handle, decorations: currentDecorations } = interactionRef.current;
      secondaryPointer.noteSecondaryPress();
      secondaryPointer.watch(getCframes());
      if (!handle) return;
      const event = contextMenuToEvent(container.current, data, currentLocator(), {
        decorations: currentDecorations,
        navigatorFrames: getCframes(),
      });
      if (event) handle(event);
    },
    peripheral: function (data): void {
      switch (data.type) {
        case NavPeripheralType.zoomIn:  zoomIn();  break;
        case NavPeripheralType.zoomOut: zoomOut(); break;
        default: {
          const actionKey = fromActionPeripheralType(data.type);

          if (actionKey === ThActionsKeys.fullscreen) {
            handleFullscreen();
            return;
          }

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
        }
      }
    },
  }), [setLocalData, canGoBackward, canGoForward, dispatch, toggleIsImmersive, zoomIn, zoomOut, profile, handleFullscreen, getFocusedDockableKey, currentLocator, getCframes, updateAdjacentItems, clearAdjacentItems, updateCurrentTocEntry, clearCurrentTocEntry]);

  // getLocalData() returns a plain JSON.parse()'d object on cold load (not yet a real
  // Locator instance) — the navigator calls Timeline.locate() on this at startup, which
  // needs real prototype methods (.time(), etc.), so deserialize it here at the point of use.
  const initialPosition = useMemo(() => {
    const stored = getLocalData();
    return stored ? (Locator.deserialize(stored) ?? null) : null;
  }, [getLocalData]);

  // Initialize reader using the new composite hook
  const { navigatorReady } = useWebPubReaderInit({
    container,
    publication,
    initialPosition,
    listeners,
    preferences,
    cache,
    isFontFamilyUsed,
    fontLanguage,
    hasDisplayTransformability,
    getFontMetadata,
    injectFontResources,
    removeFontResources,
    getFontInjectables,
    contentProtectionConfig: mergeContentProtection(
      resolveContentProtectionConfig(preferences.contentProtection, t),
      Boolean(interactions.onContextMenu),
    ),
    keyboardPeripherals,
    onNavigatorReady: () => {
      dispatch(setLoading(false));
    },
  });

  useReaderDecorations({
    getNavigator: getNavigatorInstance,
    decorations,
    onDecorationActivated: interactions.onDecorationActivated
      ? (event) => {
          if (secondaryPointer.secondaryPressedRecently()) return;
          interactions.onDecorationActivated?.(
            readiumDecorationActivationToEvent(
              event,
              container.current,
              getCframes(),
              getNavigatorInstance(),
            ),
          );
        }
      : undefined,
  });

  useTocTreeBuilder(publication, navigatorReady, getNavigatorTimeline);

  return (
    <>
    <NavigatorProvider visualNavigator={ webPubNavigator } publication={ publication }>
      <main className={ readerStyles.main }>
        <StatefulDockingWrapper>
          <div
            ref={ containerRefSetter }
            className={
              classNames(
                getReaderClassNames({
                  isScroll: true,
                  isImmersive,
                  isHovering,
                  layoutUI,
                  breakpoint,
                  containerBreakpoint
                })
              )
            }
          >
            <StatefulReaderHeader 
              actionKeys={ preferences.actions.webPubOrder }
              actionsOrder={ preferences.actions.webPubOrder }
              layout={ layoutUI } 
              runningHeadFormatPref={ preferences.theming.header?.runningHead?.format?.webPub }
            />

            <article className={ readerStyles.wrapper } aria-label={ t("reader.app.publicationWrapper") }>
              <div id="thorium-web-container" className={ readerStyles.iframeContainer } ref={ container }></div>
              <SearchResultControls />
            </article>

          <StatefulReaderFooter
            layout={ layoutUI }
            publication={ publication }
            progressionFormatPref={ preferences.theming.progression?.format?.webPub }
            progressionFormatFallback={ ThProgressionFormat.readingOrderIndex }
          />
        </div>
      </StatefulDockingWrapper>
    </main>
  </NavigatorProvider>
  </>
)};
