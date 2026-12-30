import assert from "node:assert/strict";
import { test } from "node:test";
import { configureStore, type Store } from "@reduxjs/toolkit";

import globalPreferences, { setLocale } from "./globalPreferencesReducer";
import { ThReduxGlobalPreferencesAdapter } from "./ThReduxGlobalPreferencesAdapter";
import type { AppState } from "./store";

function fixture() {
  const store = configureStore({ reducer: { globalPreferences } });
  const subscribe = store.subscribe;
  let active = 0;
  store.subscribe = listener => {
    active++;
    const stop = subscribe(listener);
    return () => {
      active--;
      stop();
    };
  };
  return { store: store as Store<AppState>, active: () => active };
}

test("discarded renders and failed initial callbacks leave no subscription", () => {
  const { store, active } = fixture();
  const adapter = new ThReduxGlobalPreferencesAdapter(store);
  assert.equal(active(), 0);
  assert.throws(() => adapter.subscribe(() => { throw Error("failed mount"); }), /failed mount/);
  assert.equal(active(), 0);
});

test("consumers share one subscription and reattach to the latest locale", () => {
  const { store, active } = fixture();
  const adapter = new ThReduxGlobalPreferencesAdapter(store, { locale: "en" });
  const first: (string | undefined)[] = [];
  const second: (string | undefined)[] = [];
  const a = (prefs: { locale?: string }) => first.push(prefs.locale);
  const b = (prefs: { locale?: string }) => second.push(prefs.locale);
  store.dispatch(setLocale("fr"));
  adapter.subscribe(a);
  adapter.subscribe(b);
  assert.equal(active(), 1);
  adapter.setPreferences({ locale: "en" });
  adapter.unsubscribe(a);
  assert.equal(active(), 1);
  store.dispatch(setLocale(undefined));
  adapter.unsubscribe(b);
  assert.equal(active(), 0);
  store.dispatch(setLocale("fr"));
  assert.deepEqual(first, ["fr", "en"]);
  assert.deepEqual(second, ["fr", "en", undefined]);
  adapter.subscribe(a);
  assert.equal(active(), 1);
  assert.deepEqual(first, ["fr", "en", "fr"]);
  adapter.unsubscribe(a);
  assert.equal(active(), 0);
});

test("persisted locale and explicit overrides survive effect replay", () => {
  const { store, active } = fixture();
  store.dispatch(setLocale("fr"));
  for (const initial of [undefined, { locale: "en" }, { locale: undefined }]) {
    const adapter = new ThReduxGlobalPreferencesAdapter(store, initial);
    const seen: (string | undefined)[] = [];
    const read = (prefs: { locale?: string }) => seen.push(prefs.locale);
    adapter.subscribe(read);
    adapter.unsubscribe(read);
    adapter.subscribe(read);
    const expected = initial ? initial.locale : "fr";
    assert.deepEqual(seen, [expected, expected]);
    adapter.unsubscribe(read);
    assert.equal(active(), 0);
  }
});
