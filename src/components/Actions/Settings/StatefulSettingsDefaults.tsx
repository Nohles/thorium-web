"use client";

import settingsStyles from "../../Settings/assets/styles/thorium-web.reader.settings.module.css";

import { useReaderNavigation } from "../../Reader/ReaderNavigationContext";

/**
 * The app's "Reset to my defaults" and "Make these my defaults" actions, at
 * the bottom of the settings panel. Renders nothing unless the app passes
 * `navigation.settingsDefaults`.
 */
export const StatefulSettingsDefaults = () => {
  const { settingsDefaults } = useReaderNavigation();
  if (!settingsDefaults || (!settingsDefaults.onReset && !settingsDefaults.onMakeDefault)) return null;
  const {
    status,
    onReset,
    resetLabel = "Reset to my defaults",
    canReset = true,
    onMakeDefault,
    makeDefaultLabel = "Make these my defaults",
    canMakeDefault = true,
  } = settingsDefaults;

  return (
    <section className={ settingsStyles.defaultsSection } aria-label="Your defaults">
      { status ? <p className={ settingsStyles.defaultsStatus } role="status">{ status }</p> : null }
      <div className={ settingsStyles.defaultsActions }>
        { onReset ? (
          <button
            type="button"
            className={ settingsStyles.defaultsButton }
            disabled={ !canReset }
            onClick={ onReset }
          >
            { resetLabel }
          </button>
        ) : null }
        { onMakeDefault ? (
          <button
            type="button"
            className={ settingsStyles.defaultsButton }
            disabled={ !canMakeDefault }
            onClick={ onMakeDefault }
          >
            { makeDefaultLabel }
          </button>
        ) : null }
      </div>
    </section>
  );
};
