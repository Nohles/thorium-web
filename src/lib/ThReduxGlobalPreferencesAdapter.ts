import { Store } from "@reduxjs/toolkit";

import { ThGlobalPreferences } from "@/preferences/globalPreferences";
import { ThGlobalPreferencesAdapter } from "@/preferences/adapters/ThGlobalPreferencesAdapter";
import { AppState } from "@/lib/store";
import { setLocale } from "@/lib/globalPreferencesReducer";

export class ThReduxGlobalPreferencesAdapter implements ThGlobalPreferencesAdapter {
  private store: Store<AppState>;
  private listeners: Set<(prefs: ThGlobalPreferences) => void> = new Set();
  private currentPreferences: ThGlobalPreferences;
  private unsubscribeStore?: () => void;
  private lastStorePreferences: AppState["globalPreferences"];

  constructor(store: Store<AppState>, initialPreferences?: ThGlobalPreferences) {
    this.store = store;
    this.lastStorePreferences = store.getState().globalPreferences;
    this.currentPreferences = initialPreferences ?? this.lastStorePreferences ?? {};
  }

  private handleStoreChange = () => {
    this.lastStorePreferences = this.store.getState().globalPreferences;
    const locale = this.lastStorePreferences?.locale;
    if (locale !== this.currentPreferences.locale) {
      this.currentPreferences = { locale };
      this.notifyListeners(this.currentPreferences);
    }
  };

  getPreferences(): ThGlobalPreferences {
    // Catch changes before mount or while detached, keeping explicit initial
    // preferences if the Redux slice has not changed.
    const snapshot = this.store.getState().globalPreferences;
    if (!this.listeners.size && snapshot !== this.lastStorePreferences) {
      this.lastStorePreferences = snapshot;
      this.currentPreferences = snapshot ?? {};
    }
    return { ...this.currentPreferences };
  }

  setPreferences(prefs: ThGlobalPreferences): void {
    this.currentPreferences = { ...prefs };
    this.store.dispatch(setLocale(prefs.locale));
    this.notifyListeners(this.currentPreferences);
  }

  subscribe(callback: (prefs: ThGlobalPreferences) => void): void {
    this.unsubscribeStore ??= this.store.subscribe(this.handleStoreChange);
    const preferences = this.getPreferences();
    this.listeners.add(callback);
    try {
      callback(preferences);
    } catch (error) {
      this.unsubscribe(callback);
      throw error;
    }
  }

  unsubscribe(callback: (prefs: ThGlobalPreferences) => void): void {
    this.listeners.delete(callback);
    if (!this.listeners.size) {
      this.unsubscribeStore?.();
      this.unsubscribeStore = undefined;
    }
  }

  private notifyListeners(prefs: ThGlobalPreferences): void {
    const copy = { ...prefs };
    this.listeners.forEach(cb => cb(copy));
  }
}
