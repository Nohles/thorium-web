"use client";

import { useCallback, useEffect, useState } from "react";

import { DEFAULT_TOC_VIEW_PREFERENCES, TocViewPreferences } from "@/helpers/tocNavigator";

// One choice for every publication: the Contents panel opens the way it was last left.
const STORAGE_KEY = "thorium-web.toc-view.v1";

const listeners = new Set<(value: TocViewPreferences) => void>();

export const parseTocViewPreferences = (raw: string | null): TocViewPreferences => {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object") {
      const { sort, view } = parsed as Record<string, unknown>;
      return { sort: sort === "desc" ? "desc" : "asc", view: view === "grid" ? "grid" : "list" };
    }
  } catch {
    // Fall through to the defaults.
  }
  return DEFAULT_TOC_VIEW_PREFERENCES;
};

const read = (): TocViewPreferences => {
  try {
    return parseTocViewPreferences(globalThis.localStorage?.getItem(STORAGE_KEY) ?? null);
  } catch {
    return DEFAULT_TOC_VIEW_PREFERENCES;
  }
};

export const useTocViewPreferences = () => {
  // Read after mount so server and first client render agree.
  const [value, setValue] = useState<TocViewPreferences>(DEFAULT_TOC_VIEW_PREFERENCES);

  useEffect(() => {
    setValue(read());
    listeners.add(setValue);
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setValue(parseTocViewPreferences(event.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(setValue);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const update = useCallback((patch: Partial<TocViewPreferences>) => {
    const next = { ...read(), ...patch };
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private mode or blocked storage: keep the choice for this session only.
    }
    listeners.forEach(listener => listener(next));
  }, []);

  return [value, update] as const;
};
