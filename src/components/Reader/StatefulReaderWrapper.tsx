import type { ComicReadingMode } from "@/lib/comicSettingsReducer";
import { lazy, Suspense, useState, useEffect, useMemo, type ReactNode } from "react";

import { Publication, Locator } from "@readium/shared";
import { getScriptMode } from "@readium/navigator";
import { ThThemeKeys, ThemeKeyType, useTheming } from "@/preferences";

import { usePreferences } from "@/preferences/hooks/usePreferences";
import { useAudioPreferences } from "@/preferences/hooks/useAudioPreferences";
import { ThAudioPreferencesProvider } from "@/preferences/ThAudioPreferencesProvider";
import { ThPreferencesProvider } from "@/preferences/ThPreferencesProvider";
import { ThI18nProvider } from "@/i18n/ThI18nProvider";

import { useAppSelector, useAppDispatch } from "@/lib/hooks";
import {
  setBreakpoint,
  setContainerBreakpoint,
  setColorScheme,
  setContrast,
  setForcedColors,
  setMonochrome,
  setReducedMotion,
  setReducedTransparency,
} from "@/lib/themeReducer";
import { setFontLanguage, setCoverTheme } from "@/lib/publicationReducer";
import { propsToCSSVars } from "@/core/Helpers/propsToCSSVars";
import { prefixString } from "@/core/Helpers/prefixString";
import { useCoverBlobUrl } from "@/hooks/useCoverBlobUrl";
import { ThPlugin } from "../Plugins";
import { StatefulLoader, DefaultLoaderScreen, UnlabelledLoaderScreen } from "@/components/Misc";
import { ThPreferences, CustomizableKeys } from "@/preferences/preferences";
import { ThAudioPreferences } from "@/preferences/audioPreferences";
import { ThPreferencesAdapter } from "@/preferences/adapters/ThPreferencesAdapter";
import { ThAudioPreferencesAdapter } from "@/preferences/adapters/ThAudioPreferencesAdapter";
import { InitOptions } from "i18next";
import {
  ReaderNavigationProvider,
  useReaderNavigation,
  type ReaderNavigation,
  type ReaderSourceSelection,
} from "./ReaderNavigationContext";
import { audioPagePalette, COVER_COLORS } from "../Audio/Page/audioPalette";
import type { ReaderInteractionProps } from "./ReaderInteractions";
import type { DictionaryReaderCallbacks } from "./DictionaryReaderAdapter";

export type {
  DictionaryReaderCallbacks,
  ReaderDecoration,
  ReaderDecorationActivation,
  ReaderTextSelection,
} from "./DictionaryReaderAdapter";

const StatefulEpubReader = lazy(() => import("@/components/Epub/StatefulReader").then(mod => ({ default: mod.StatefulReader })));
const StatefulWebPubReader = lazy(() => import("@/components/WebPub/StatefulReader").then(mod => ({ default: mod.ExperimentalWebPubStatefulReader })));
const StatefulPlayer = lazy(() => import("@/components/Audio/StatefulPlayer").then(mod => ({ default: mod.StatefulPlayer })));

const StatefulComicReader = lazy(() => import("@/components/Comic/StatefulComicReader").then(mod => ({ default: mod.StatefulComicReader })));

export interface PositionStorage {
  get: () => Locator | undefined;
  set: (locator: Locator) => void | Promise<void>;
}

export interface StatefulReaderProps extends ReaderInteractionProps {
  publication: Publication;
  localDataKey: string | null;
  plugins?: ThPlugin[];
  positionStorage?: PositionStorage;
  coverUrl?: string;
  containerRefSetter?: (el: Element | null) => void;
  /** @deprecated Use ReaderInteractionProps directly. */
  dictionary?: DictionaryReaderCallbacks;
  /** Comics: the mode the reading-mode setting's Auto option shows. */
  comicAutoReadingMode?: `${ComicReadingMode}`;
}

export type ThPluginFactory = () => ThPlugin[] | Promise<ThPlugin[]>;

export interface ReaderPlugins {
  epub?: ThPluginFactory;
  webPub?: ThPluginFactory;
  audio?: ThPluginFactory;
  comic?: ThPluginFactory;
}

export interface ReaderComponentProps<
  P extends "epub" | "webPub" | "audio" | "comic" | undefined | null = undefined,
  K extends CustomizableKeys = {}
> extends ReaderInteractionProps {
  profile: P;
  publication: Publication;
  localDataKey: string | null;
  isLoading?: boolean;
  positionStorage?: PositionStorage;
  coverUrl?: string;
  /**
   * Replaces the built-in loading surface shown while the publication opens and
   * the Readium navigator boots. Host applications own the surrounding chrome,
   * so they usually supply a screen that matches the app they are embedding the
   * reader in. Omit to keep the built-in spinner.
   *
   * Must cover its own area: it replaces the loader overlay, not the reader.
   */
  loader?: ReactNode;
  plugins?: ReaderPlugins;
  i18n?: Partial<InitOptions>;
  navigation?: ReaderNavigation;
  /** Multi-source selector rendered in the reader header. */
  sources?: ReaderSourceSelection;
  /** Application-owned controls rendered in the reader header. */
  headerActions?: ReactNode;
  preferences?: P extends "audio"
    ? { initialPreferences?: ThAudioPreferences<K>; adapter?: ThAudioPreferencesAdapter<K> }
    : P extends "epub" | "webPub" | "comic"
    ? { initialPreferences?: ThPreferences<K>; adapter?: ThPreferencesAdapter<K> }
    : never;
  /** @deprecated Use ReaderInteractionProps directly. */
  dictionary?: DictionaryReaderCallbacks;
  /**
   * Comics: the mode the reading-mode setting's Auto option shows, chosen by
   * the host (for example from its own analysis of the publication). Omit to
   * have Auto show single pages.
   */
  comicAutoReadingMode?: `${ComicReadingMode}`;
}

// ─── Outer wrapper — selects provider based on profile ────────────────────────

export const StatefulReaderWrapper = ({ profile, plugins, isLoading, loader, preferences, navigation, sources, headerActions, i18n: i18nOptions, coverUrl: readerCoverUrl, ...props }: ReaderComponentProps<any, any>) => {
  const [resolvedPlugins, setResolvedPlugins] = useState<ThPlugin[] | undefined>(undefined);
  const navigationContext = useMemo(
    () => ({
      ...navigation,
      sources: sources ?? navigation?.sources,
      headerActions: headerActions ?? navigation?.headerActions,
    }),
    [navigation, sources, headerActions],
  );

  const pendingFactory = profile === "epub" ? plugins?.epub
    : profile === "webPub" ? plugins?.webPub
    : profile === "audio" ? plugins?.audio
    : profile === "comic" ? plugins?.comic
    : undefined;

  useEffect(() => {
    if (!pendingFactory) return;
    const result = pendingFactory();
    if (result instanceof Promise) {
      result.then(setResolvedPlugins);
    } else {
      setResolvedPlugins(result);
    }
  }, [pendingFactory]);

  // Show the loading surface rather than nothing while an async plugin factory
  // resolves. This sits above every provider, so it must not assume any of them
  // — in particular it cannot use `useI18n`, which needs `ThI18nProvider` to
  // have run first.
  if (pendingFactory && resolvedPlugins === undefined) {
    return (
      <StatefulLoader isLoading loader={ loader ?? <UnlabelledLoaderScreen /> }>
        { null }
      </StatefulLoader>
    );
  }

  const manifestCoverUrl = props.publication?.getCover()?.toURL(props.publication.baseURL);
  const coverUrl = readerCoverUrl ?? manifestCoverUrl;

  if (profile === "audio") {
    return (
      <ReaderNavigationProvider value={ navigationContext }>
        <ThAudioPreferencesProvider
          devMode={ process.env.NODE_ENV !== "production" }
          initialPreferences={ preferences?.initialPreferences as ThAudioPreferences<any> | undefined }
          adapter={ preferences?.adapter as ThAudioPreferencesAdapter<any> | undefined }
        >
          <ThI18nProvider { ...i18nOptions }>
            <StatefulAudioContent { ...props } coverUrl={ coverUrl } plugins={ resolvedPlugins } externalLoading={ isLoading ?? false } loader={ loader } />
          </ThI18nProvider>
        </ThAudioPreferencesProvider>
      </ReaderNavigationProvider>
    );
  }

  return (
    <ReaderNavigationProvider value={ navigationContext }>
      <ThPreferencesProvider
        devMode={ process.env.NODE_ENV !== "production" }
        initialPreferences={ preferences?.initialPreferences as ThPreferences<any> | undefined }
        adapter={ preferences?.adapter as ThPreferencesAdapter<any> | undefined }
      >
        <ThI18nProvider { ...i18nOptions }>
          <StatefulLoader isLoading={ isLoading ?? false } loader={ loader }>
            <StatefulReaderContent profile={ profile } { ...props } coverUrl={ coverUrl } plugins={ resolvedPlugins } loader={ loader } />
          </StatefulLoader>
        </ThI18nProvider>
      </ThPreferencesProvider>
    </ReaderNavigationProvider>
  );
};

// ─── Audio inner content ──────────────────────────────────────────────────────

interface AudioContentProps {
  publication: Publication;
  localDataKey: string | null;
  positionStorage?: PositionStorage;
  coverUrl?: string;
  /** Host plugins; the player falls back to its defaults without them. */
  plugins?: any[];
  externalLoading: boolean;
  /** Host-owned loading surface, threaded through to the built-in one by default. */
  loader?: ReactNode;
}

const StatefulAudioContent = ({ publication, localDataKey, positionStorage, coverUrl, plugins, externalLoading, loader }: AudioContentProps) => {
  const { preferences } = useAudioPreferences();
  const themeObject = useAppSelector(state => state.theming?.theme ?? {});
  const dispatch = useAppDispatch();

  const { coverBlobUrl, coverReady } = useCoverBlobUrl(coverUrl);

  // The audiobook page brings its own colors, which its dialogs and tooltips
  // share through the reader theme.
  const { audioPage } = useReaderNavigation();
  const coverTheme = useAppSelector(state => state.publication.coverTheme);
  const pageThemes = audioPage?.themes;
  const pageTheme = pageThemes?.items.find(theme => theme.id === pageThemes.selectedId);
  const isCoverTheme = !pageTheme || Boolean(pageTheme.isCover);
  const pageBackground = pageTheme?.background ?? COVER_COLORS.background;
  const pageText = pageTheme?.text ?? COVER_COLORS.text;
  const pageAccent = pageTheme?.accent;
  const coverColor = isCoverTheme ? coverTheme?.background : undefined;
  const hasPage = Boolean(audioPage);
  const page = useMemo(() => hasPage
    ? {
        palette: audioPagePalette({ background: pageBackground, text: pageText, accent: pageAccent }, coverColor),
        hasGlow: isCoverTheme,
      }
    : undefined, [hasPage, pageBackground, pageText, pageAccent, coverColor, isCoverTheme]);
  const themeKeys = useMemo(
    () => page ? { ...preferences.theming.themes.keys, audioPage: page.palette.tokens } : preferences.theming.themes.keys,
    [page, preferences.theming.themes.keys],
  );

  const { themeResolved, setContainerRef } = useTheming<ThemeKeyType>({
    theme: page ? "audioPage" : themeObject.audio ?? "auto",
    themeKeys,
    systemKeys: preferences.theming.themes.systemThemes,
    breakpointsMap: preferences.theming.breakpoints,
    coverUrl: coverBlobUrl,
    autoThemeSource: "cover",
    initProps: {
      ...propsToCSSVars(preferences.theming.icon, { prefix: prefixString("icon") }),
      ...propsToCSSVars(preferences.theming.layout, {
        prefix: prefixString("layout"),
        exclude: ["ui", "compact", "expanded", "progressBar"]
      })
    },
    onCoverThemeGenerated: (themeTokens) => dispatch(setCoverTheme(themeTokens)),
    onBreakpointChange: (breakpoint) => dispatch(setBreakpoint(breakpoint)),
    onContainerBreakpointChange: (breakpoint) => dispatch(setContainerBreakpoint(breakpoint)),
    onColorSchemeChange: (colorScheme) => dispatch(setColorScheme(colorScheme)),
    onContrastChange: (contrast) => dispatch(setContrast(contrast)),
    onForcedColorsChange: (forcedColors) => dispatch(setForcedColors(forcedColors)),
    onMonochromeChange: (isMonochrome) => dispatch(setMonochrome(isMonochrome)),
    onReducedMotionChange: (reducedMotion) => dispatch(setReducedMotion(reducedMotion)),
    onReducedTransparencyChange: (reducedTransparency) => dispatch(setReducedTransparency(reducedTransparency))
  });

  return (
    <StatefulLoader isLoading={ externalLoading || !themeResolved || !coverReady } loader={ loader }>
      {/* The player chunk is lazy. A cold open would otherwise blank the
          whole viewport while it arrives. */}
      <Suspense fallback={ loader ?? <DefaultLoaderScreen /> }>
        <StatefulPlayer publication={ publication } localDataKey={ localDataKey } plugins={ plugins } positionStorage={ positionStorage } coverUrl={ coverBlobUrl } containerRefSetter={ setContainerRef } page={ page } />
      </Suspense>
    </StatefulLoader>
  );
};

// ─── Reader inner content ─────────────────────────────────────────────────────

interface ReaderContentProps extends ReaderInteractionProps {
  profile: "epub" | "webPub" | "comic" | undefined | null;
  publication: Publication;
  localDataKey: string | null;
  positionStorage?: PositionStorage;
  plugins?: ThPlugin[];
  coverUrl?: string;
  dictionary?: DictionaryReaderCallbacks;
  /** Host-owned loading surface, reused for the lazy reader chunk's fallback. */
  loader?: ReactNode;
  comicAutoReadingMode?: `${ComicReadingMode}`;
}

const StatefulReaderContent = ({ profile, publication, plugins, coverUrl, dictionary, loader, comicAutoReadingMode, ...props }: ReaderContentProps) => {
  const { preferences, resolveFontLanguage } = usePreferences();
  const themeObject = useAppSelector(state => state.theming?.theme ?? {});
  const customThemes = useAppSelector(state => state.theming.customThemes);
  const isFXL = useAppSelector(state => state.publication.isFXL);
  const themeKeys = useMemo(
    () => ({
      ...preferences.theming.themes.keys,
      ...customThemes
    }),
    [customThemes, preferences.theming.themes.keys]
  );
  const theme = profile === "epub"
    ? ((isFXL ? themeObject.fxl : themeObject.reflow) ?? "auto")
    : profile === "comic"
      ? (themeObject.fxl ?? "auto")
      : ThThemeKeys.light;
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (!publication) return;
    const resolvedLang = resolveFontLanguage(
      publication.metadata.languages?.[0],
      getScriptMode(publication.metadata)
    );
    dispatch(setFontLanguage(resolvedLang));
  }, [publication, resolveFontLanguage, dispatch]);

  const { setContainerRef } = useTheming<ThemeKeyType>({
    theme,
    themeKeys,
    systemKeys: preferences.theming.themes.systemThemes,
    breakpointsMap: preferences.theming.breakpoints,
    coverUrl,
    autoThemeSource: "system",
    initProps: {
      ...propsToCSSVars(preferences.theming.arrow, { prefix: prefixString("arrow") }),
      ...propsToCSSVars(preferences.theming.icon, { prefix: prefixString("icon") }),
      ...propsToCSSVars(preferences.theming.layout, {
        prefix: prefixString("layout"),
        exclude: ["ui"]
      })
    },
    onCoverThemeGenerated: (themeTokens) => dispatch(setCoverTheme(themeTokens)),
    onBreakpointChange: (breakpoint) => dispatch(setBreakpoint(breakpoint)),
    onContainerBreakpointChange: (breakpoint) => dispatch(setContainerBreakpoint(breakpoint)),
    onColorSchemeChange: (colorScheme) => dispatch(setColorScheme(colorScheme)),
    onContrastChange: (contrast) => dispatch(setContrast(contrast)),
    onForcedColorsChange: (forcedColors) => dispatch(setForcedColors(forcedColors)),
    onMonochromeChange: (isMonochrome) => dispatch(setMonochrome(isMonochrome)),
    onReducedMotionChange: (reducedMotion) => dispatch(setReducedMotion(reducedMotion)),
    onReducedTransparencyChange: (reducedTransparency) => dispatch(setReducedTransparency(reducedTransparency))
  });

  // Every reader chunk is lazy, and the loader is not holding for this phase,
  // so this fallback is the surface the user actually sees. It has to be the
  // host's screen, or the open would show two different ones back to back.
  const suspenseFallback = loader ?? <DefaultLoaderScreen />;

  switch (profile) {
    case "epub":
      return <Suspense fallback={ suspenseFallback }><StatefulEpubReader publication={ publication } { ...props } plugins={ plugins } containerRefSetter={ setContainerRef } dictionary={ dictionary } /></Suspense>;
    case "comic":
      return <Suspense fallback={ suspenseFallback }><StatefulComicReader publication={ publication } { ...props } plugins={ plugins } comicAutoReadingMode={ comicAutoReadingMode } /></Suspense>;
    case "webPub":
    default:
      return <Suspense fallback={ suspenseFallback }><StatefulWebPubReader publication={ publication } { ...props } plugins={ plugins } containerRefSetter={ setContainerRef } dictionary={ dictionary } /></Suspense>;
  }
};
