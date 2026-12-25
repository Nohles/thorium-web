"use client";

import { useCallback, useId, type CSSProperties } from "react";
import { Radio, RadioGroup } from "react-aria-components";

import styles from "./assets/styles/thorium-web.audioPage.module.css";

import { useNavigator } from "@/core/Navigator";
import { useI18n } from "@/i18n/useI18n";
import { useAppDispatch, useAppSelector } from "@/lib/hooks";
import { setAutoPlay, setProgressScope, setSkipBackwardInterval, setSkipForwardInterval } from "@/lib/audioSettingsReducer";
import { ThActionsKeys, ThAudioKeys } from "@/preferences/models";
import { useAudioPreferences } from "@/preferences/hooks/useAudioPreferences";

import { useRemotePlayback } from "../Hooks/useRemotePlayback";
import { useReaderNavigation } from "../../Reader/ReaderNavigationContext";
import { CastIcon, CheckIcon, EllipsisIcon, InfoIcon, SlidersIcon } from "./icons";
import type { ReaderAudioThemes } from "./models";
import { PagePopover } from "./PageButton";
import { useActionOpen, useAudioPage } from "./pageContext";

const Row = <T extends string | number | boolean>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void;
}) => {
  const id = useId();
  return (
    <div className={ styles.setting }>
      <span id={ id }>{ label }</span>
      <RadioGroup
        aria-labelledby={ id }
        orientation="horizontal"
        className={ styles.segmented }
        value={ String(value) }
        onChange={ next => {
          const option = options.find(entry => String(entry.value) === next);
          if (option) onChange(option.value);
        } }
      >
        { options.map(option => <Radio key={ option.label } value={ String(option.value) }>{ option.label }</Radio>) }
      </RadioGroup>
    </div>
  );
};

const ThemePicker = ({ themes, coverUrl }: { themes: ReaderAudioThemes; coverUrl?: string }) => {
  const { t } = useI18n();
  return (
    <section className={ styles.themes }>
      <h3>{ t("audio.page.theme") }</h3>
      <RadioGroup aria-label={ t("audio.page.theme") } orientation="horizontal" className={ styles.swatches } value={ themes.selectedId } onChange={ themes.onSelect }>
        { themes.items.map(theme => (
          <Radio key={ theme.id } value={ theme.id } className={ styles.swatch }>
            <i style={ { background: theme.background, color: theme.text } as CSSProperties } aria-hidden="true">
              { theme.isCover && coverUrl ? <img src={ coverUrl } alt="" /> : "Aa" }
            </i>
            <span>{ theme.label }</span>
          </Radio>
        )) }
      </RadioGroup>
      { themes.status || themes.onUseDefault ? (
        <p className={ styles.themeStatus }>
          <span role="status">{ themes.status }</span>
          { themes.onUseDefault ? <button type="button" onClick={ themes.onUseDefault }>{ t("audio.page.useDefault") }</button> : null }
        </p>
      ) : null }
    </section>
  );
};

export const AudioSettingsMenu = ({ coverUrl }: { coverUrl?: string }) => {
  const { t } = useI18n();
  const { hasChapters, scope } = useAudioPage();
  const [isOpen, setOpen] = useActionOpen(ThActionsKeys.settings);
  const { audioPage, settingsDefaults } = useReaderNavigation();
  const { preferences } = useAudioPreferences();
  const { submitPreferences, getSetting } = useNavigator().media;
  const dispatch = useAppDispatch();
  const { skipBackwardInterval, skipForwardInterval, autoPlay } = useAppSelector(state => state.audioSettings);

  const seconds = (values: number[] | undefined, current: number) =>
    [...new Set([...(values ?? []), current])].sort((a, b) => a - b).map(value => ({ value, label: t("audio.page.seconds", { seconds: value }) }));

  const changeBack = useCallback(async (value: number) => {
    await submitPreferences({ skipBackwardInterval: value });
    dispatch(setSkipBackwardInterval(getSetting("skipBackwardInterval")));
  }, [submitPreferences, getSetting, dispatch]);
  const changeForward = useCallback(async (value: number) => {
    await submitPreferences({ skipForwardInterval: value });
    dispatch(setSkipForwardInterval(getSetting("skipForwardInterval")));
  }, [submitPreferences, getSetting, dispatch]);
  const changeAutoPlay = useCallback(async (value: boolean) => {
    await submitPreferences({ autoPlay: value });
    dispatch(setAutoPlay(getSetting("autoPlay")));
  }, [submitPreferences, getSetting, dispatch]);

  const { onReset, onMakeDefault, canReset = true, canMakeDefault = true } = settingsDefaults ?? {};
  return (
    <PagePopover
      label={ t("audio.page.settings") }
      icon={ <SlidersIcon /> }
      isOpen={ isOpen }
      onOpenChange={ setOpen }
      placement="bottom end"
      buttonClassName={ styles.topButton }
      className={ styles.settings }
    >
      { audioPage?.themes ? <ThemePicker themes={ audioPage.themes } coverUrl={ coverUrl } /> : null }
      { hasChapters ? (
        <Row
          label={ t("audio.page.progressBar") }
          value={ scope }
          options={ [{ value: "chapter", label: t("audio.page.scopeChapter") }, { value: "book", label: t("audio.page.scopeBook") }] }
          onChange={ value => dispatch(setProgressScope(value)) }
        />
      ) : null }
      <Row label={ t("audio.page.skipBackLabel") } value={ skipBackwardInterval } options={ seconds(preferences.settings.keys[ThAudioKeys.skipBackwardInterval]?.presets, skipBackwardInterval) } onChange={ changeBack } />
      <Row label={ t("audio.page.skipForwardLabel") } value={ skipForwardInterval } options={ seconds(preferences.settings.keys[ThAudioKeys.skipForwardInterval]?.presets, skipForwardInterval) } onChange={ changeForward } />
      { hasChapters ? (
        <Row
          label={ t("audio.page.afterChapter") }
          value={ autoPlay }
          options={ [{ value: true, label: t("audio.page.keepPlaying") }, { value: false, label: t("audio.page.stop") }] }
          onChange={ changeAutoPlay }
        />
      ) : null }
      { onReset || onMakeDefault ? (
        <div className={ styles.defaults }>
          { settingsDefaults?.status ? <p role="status">{ settingsDefaults.status }</p> : null }
          { onReset ? <button type="button" disabled={ !canReset } onClick={ onReset }>{ settingsDefaults?.resetLabel ?? "Reset to my defaults" }</button> : null }
          { onMakeDefault ? <button type="button" disabled={ !canMakeDefault } onClick={ onMakeDefault }>{ settingsDefaults?.makeDefaultLabel ?? "Make these my defaults" }</button> : null }
        </div>
      ) : null }
    </PagePopover>
  );
};

export const AudioMoreMenu = ({ isOpen, onOpenChange }: { isOpen: boolean; onOpenChange: (isOpen: boolean) => void }) => {
  const { t } = useI18n();
  const { headerActionItems = [], publicationHref } = useReaderNavigation();
  const remote = useRemotePlayback();
  const close = () => onOpenChange(false);
  const isConnected = remote.state === "connected" || remote.state === "connecting";
  if (headerActionItems.length === 0 && !remote.isAvailable && !publicationHref) return null;
  return (
    <PagePopover
      label={ t("audio.page.more") }
      icon={ <EllipsisIcon /> }
      isOpen={ isOpen }
      onOpenChange={ onOpenChange }
      placement="bottom end"
      buttonClassName={ styles.topButton }
    >
      { headerActionItems.map(({ id, label, Icon, isActive, onPress }) => (
        <button
          key={ id }
          type="button"
          className={ styles.menuItem }
          aria-pressed={ isActive }
          onClick={ () => { close(); onPress(); } }
        >
          <Icon aria-hidden="true" focusable="false" />
          <span>{ label }</span>
          { isActive ? <CheckIcon className={ styles.menuCheck } /> : null }
        </button>
      )) }
      { headerActionItems.length > 0 && (remote.isAvailable || publicationHref) ? <hr /> : null }
      { remote.isAvailable ? (
        <button type="button" className={ styles.menuItem } aria-pressed={ isConnected } onClick={ () => { close(); void remote.prompt(); } }>
          <CastIcon />
          <span>{ isConnected ? t("audio.remotePlayback.connected") : t("audio.page.otherDevice") }</span>
        </button>
      ) : null }
      { publicationHref ? (
        <a className={ styles.menuItem } href={ publicationHref }>
          <InfoIcon />
          <span>{ t("audio.page.bookPage") }</span>
        </a>
      ) : null }
    </PagePopover>
  );
};
