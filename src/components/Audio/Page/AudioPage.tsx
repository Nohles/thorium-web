"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type Ref } from "react";
import type { Publication } from "@readium/shared";

import styles from "./assets/styles/thorium-web.audioPage.module.css";

import { useNavigator } from "@/core/Navigator";
import { useI18n } from "@/i18n/useI18n";
import { useAppSelector } from "@/lib/hooks";
import { ThAudioActionKeys } from "@/preferences/models";

import { formatTimeLeft, progressWindow } from "../controls/progressScope";
import { useSleepTimerCountdown } from "../Hooks/useSleepTimerCountdown";
import { goBack as leave, useReaderBackLink } from "../../StatefulBackLink";
import { useReaderNavigation } from "../../Reader/ReaderNavigationContext";
import { AudioChapters } from "./AudioChapters";
import { useAudioClock } from "./audioClock";
import { AudioMoreMenu, AudioSettingsMenu } from "./AudioMenus";
import type { AudioPagePalette } from "./audioPalette";
import { AudioTools } from "./AudioTools";
import { AudioPageControls, AudioPageProgress, ChapterLine, UndoLink } from "./AudioTransport";
import { ArrowLeftIcon, CloseIcon, ListIcon, SearchIcon } from "./icons";
import type { ReaderAudioPanel } from "./models";
import { PageButton } from "./PageButton";
import { AudioPageProvider, useActionOpen, useAudioPage, useAudioPageValue } from "./pageContext";
import { useMoveOver } from "./useMoveOver";

const CHAPTERS = "chapters";
/** Books with more chapters than this can be searched. */
const FIND_CHAPTERS_OVER = 25;
/** Below these sizes a list takes the player's place instead of sitting beside it. */
const BESIDE_MIN_WIDTH = 760;
const BESIDE_MIN_HEIGHT = 520;

const TYPING = "input, textarea, select, [contenteditable='true'], [role='slider'], [role='dialog'], [role='menu']";

const useIsCompact = (ref: React.RefObject<HTMLElement | null>) => {
  const [isCompact, setIsCompact] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setIsCompact(el.clientWidth < BESIDE_MIN_WIDTH || el.clientHeight < BESIDE_MIN_HEIGHT);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return isCompact;
};

const Cover = ({ coverUrl, title }: { coverUrl?: string; title?: string }) => {
  const { t } = useI18n();
  const fallback = useReaderNavigation().audioPage?.coverFallback;
  const [ratio, setRatio] = useState(1);
  const [failedUrl, setFailedUrl] = useState<string>();
  const hasCover = Boolean(coverUrl) && failedUrl !== coverUrl;
  return (
    <div className={ styles.cover } data-move="cover" style={ { "--ratio": hasCover ? ratio : 1 } as CSSProperties }>
      { hasCover ? (
        <img
          src={ coverUrl }
          alt={ title || t("audio.player.coverAlt") }
          onLoad={ event => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (naturalWidth && naturalHeight) setRatio(naturalWidth / naturalHeight);
          } }
          onError={ () => setFailedUrl(coverUrl) }
        />
      ) : fallback ?? <span className={ styles.plainCover }>{ title }</span> }
    </div>
  );
};

const useByline = (publication: Publication) => {
  const { t } = useI18n();
  const byline = useReaderNavigation().audioPage?.byline;
  if (byline !== undefined) return byline;
  const names = (people?: { items: { name: { getTranslation: (locale: string) => string } }[] }) =>
    people?.items.map(person => person.name.getTranslation("en")).filter(Boolean).join(", ");
  const author = names(publication.metadata.authors);
  const narrator = names(publication.metadata.narrators);
  if (author && narrator) return t("audio.page.byline", { author, narrator });
  return author || (narrator ? t("audio.page.readBy", { narrator }) : undefined);
};

/** The small player under a list that fills the page. */
const MiniPlayer = ({ coverUrl, title, onShowPlayer }: { coverUrl?: string; title: string; onShowPlayer: () => void }) => {
  const { t } = useI18n();
  const { clock, rows, hasChapters, scope, undo } = useAudioPage();
  const rate = useAppSelector(state => state.audioSettings.playbackRate) || 1;
  const index = useAudioClock(clock, snapshot => snapshot.chapterIndex);
  const left = useAudioClock(clock, ({ chapters, position, total }) =>
    formatTimeLeft((progressWindow(scope, chapters, position, total).end - position) / rate));
  return (
    <div className={ styles.mini }>
      <AudioPageProgress edge />
      <button type="button" className={ styles.miniCover } aria-label={ t("audio.page.cover") } onClick={ onShowPlayer }>
        <Cover coverUrl={ coverUrl } title={ title } />
      </button>
      <div className={ styles.miniText }>
        <b>{ hasChapters ? rows[Math.max(0, index)]?.title : title }</b>
        { undo !== null ? <UndoLink /> : <span>{ t("audio.page.timeLeft", { time: left }) }</span> }
      </div>
      <AudioPageControls compact />
    </div>
  );
};

const Panel = ({ panel, onClose }: { panel: ReaderAudioPanel | typeof CHAPTERS; onClose: () => void }) => {
  const { t } = useI18n();
  const { rows, jump } = useAudioPage();
  const [query, setQuery] = useState("");
  const isChapters = panel === CHAPTERS;
  const label = isChapters ? t("audio.page.chapters") : panel.label;
  return (
    <section className={ styles.panel } aria-label={ label }>
      <div className={ styles.panelHead }>
        <h2>{ label }</h2>
        { !isChapters && panel.note ? <span className={ styles.panelNote }>{ panel.note }</span> : null }
        { isChapters && rows.length > FIND_CHAPTERS_OVER ? (
          <label className={ styles.find }>
            <SearchIcon />
            <input
              value={ query }
              onChange={ event => setQuery(event.target.value) }
              onKeyDown={ event => {
                if (event.key !== "Escape" || !query) return;
                event.stopPropagation();
                setQuery("");
              } }
              placeholder={ t("audio.page.findChapter") }
              aria-label={ t("audio.page.findChapter") }
            />
          </label>
        ) : null }
        <PageButton label={ t("audio.page.close") } onPress={ onClose } className={ styles.panelClose }><CloseIcon /></PageButton>
      </div>
      { isChapters ? <AudioChapters query={ query } /> : (
        <div className={ `${ styles.list } ${ styles.host }` }><panel.Content jump={ jump } close={ onClose } /></div>
      ) }
    </section>
  );
};

export interface AudioPageProps {
  publication: Publication;
  coverUrl?: string;
  palette: AudioPagePalette;
  /** The selected theme shows the cover as a glow behind the page. */
  hasGlow: boolean;
  containerRef?: Ref<HTMLDivElement>;
  playbackError?: React.ReactNode;
}

/**
 * The audiobook page: the cover and controls in one calm column, with
 * chapters and the app's own lists opening beside it, on the same background.
 */
export const AudioPage = ({ publication, coverUrl, palette, hasGlow, containerRef, playbackError }: AudioPageProps) => {
  const { t } = useI18n();
  const rootRef = useRef<HTMLDivElement>(null);
  const isCompact = useIsCompact(rootRef);
  const value = useAudioPageValue(palette, isCompact);
  const { hasChapters, toggle } = value;
  const { audioPage, headerActions } = useReaderNavigation();
  const { skipBackward, skipForward } = useNavigator().media;
  const isPlaying = useAppSelector(state => state.player.status === "playing");
  const backLink = useReaderBackLink();
  const byline = useByline(publication);
  useSleepTimerCountdown();

  const title = publication.metadata.title.getTranslation("en");

  // Chapters share their open state with the classic player's shortcut.
  const [chaptersOpen, setChaptersOpen] = useActionOpen(ThAudioActionKeys.toc);
  const [hostPanel, setHostPanel] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const panels = audioPage?.panels ?? [];
  const openHostPanel = panels.find(entry => entry.id === hostPanel);
  const panel = openHostPanel ?? (chaptersOpen && hasChapters ? CHAPTERS : null);
  const panelId = panel === null ? null : panel === CHAPTERS ? CHAPTERS : panel.id;
  const capture = useMoveOver(rootRef, `${ isCompact }:${ panelId !== null }`);

  const show = useCallback((id: string | null) => {
    capture();
    setHostPanel(id === CHAPTERS ? null : id);
    setChaptersOpen(id === CHAPTERS);
  }, [capture, setChaptersOpen]);
  const toggleChapters = useCallback(() => show(panelId === CHAPTERS ? null : CHAPTERS), [panelId, show]);
  const close = useCallback(() => show(null), [show]);

  // The shortcut opens chapters over another list.
  useEffect(() => { if (chaptersOpen) setHostPanel(null); }, [chaptersOpen]);

  const onBookmark = audioPage?.onBookmark;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (event.key === "Escape") {
        if (panelId !== null && !target?.closest("[role='dialog']")) close();
        return;
      }
      if (target?.closest(TYPING)) return;
      if (event.key === " ") {
        if (target?.closest("button, a")) return;
        toggle();
      } else if (event.key === "ArrowLeft") skipBackward();
      else if (event.key === "ArrowRight") skipForward();
      else if (event.key === "b" && onBookmark) onBookmark();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [close, onBookmark, panelId, skipBackward, skipForward, toggle]);

  const panelButton = (id: string, label: string, icon: React.ReactNode) => (
    <PageButton
      key={ id }
      label={ panelId === id ? t("audio.page.closePanel", { name: label.toLocaleLowerCase() }) : label }
      isPressed={ panelId === id }
      onPress={ () => show(panelId === id ? null : id) }
      className={ styles.topButton }
    >
      { icon }
    </PageButton>
  );

  const fillsPage = isCompact && panel !== null;
  const list = panel !== null ? <Panel key={ panelId } panel={ panel } onClose={ close } /> : null;

  return (
    <AudioPageProvider value={ value }>
      <div
        ref={ containerRef }
        className={ styles.shell }
        style={ palette.vars as CSSProperties }
        data-scheme={ palette.scheme }
        data-playing={ isPlaying || undefined }
      >
        <div ref={ rootRef } className={ styles.page } data-compact={ isCompact || undefined } data-panel={ panelId ?? undefined }>
          { hasGlow && coverUrl ? <div className={ styles.glow } style={ { backgroundImage: `url("${ coverUrl }")` } } aria-hidden="true" /> : null }
          <header className={ styles.top } aria-label={ t("reader.app.header.label") }>
            { backLink ? (
              <a href={ backLink.href } onClick={ leave } className={ styles.topButton } aria-label={ t("audio.page.back") } title={ t("audio.page.back") }>
                <ArrowLeftIcon />
              </a>
            ) : null }
            <div className={ styles.topEnd }>
              { panels.map(({ id, label, Icon }) => panelButton(id, label, <Icon aria-hidden="true" />)) }
              { hasChapters ? panelButton(CHAPTERS, t("audio.page.chapters"), <ListIcon />) : null }
              <AudioSettingsMenu coverUrl={ coverUrl } />
              <AudioMoreMenu isOpen={ moreOpen } onOpenChange={ setMoreOpen } />
              { headerActions }
            </div>
          </header>
          { fillsPage ? (
            <>
              { list }
              { playbackError }
              <MiniPlayer coverUrl={ coverUrl } title={ title } onShowPlayer={ close } />
            </>
          ) : (
            <div className={ styles.stage }>
              <article className={ styles.player } data-error={ playbackError ? "" : undefined }>
                <div className={ styles.coverBox }><Cover coverUrl={ coverUrl } title={ title } /></div>
                <div className={ styles.title } data-move="title">
                  <h1>{ title }</h1>
                  { byline ? <p>{ byline }</p> : null }
                </div>
                <div className={ styles.bar } data-move="bar">
                  <ChapterLine isOpen={ panelId === CHAPTERS } onPress={ toggleChapters } />
                  <AudioPageProgress />
                  { playbackError }
                </div>
                <div className={ styles.controls } data-move="controls"><AudioPageControls /></div>
                <div className={ styles.toolsBox } data-move="tools"><AudioTools /></div>
              </article>
              { list }
            </div>
          ) }
        </div>
      </div>
    </AudioPageProvider>
  );
};
