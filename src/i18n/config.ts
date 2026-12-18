import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import Backend from "i18next-http-backend";
import { InitOptions } from "i18next";
import { matchLocale, supportedLocales } from "./supported-locales";

export const DEFAULT_CONFIG: InitOptions = {
  fallbackLng: "en",
  load: "all",
  supportedLngs: supportedLocales,
  detection: {
    order: ["navigator"],
    caches: []
  },
  interpolation: {
    escapeValue: false
  },
  backend: {
    loadPath: "/locales/{{lng}}/{{ns}}.json"
  },
  ns: ["thorium-shared", "thorium-web"],
  defaultNS: ["thorium-web", "thorium-shared"],
  returnEmptyString: false
};

let pendingInitialization: ReturnType<typeof i18n.init> | undefined;

export const initI18n = async (options: Partial<InitOptions> = {}) => {
  if (i18n.isInitialized) {
    return i18n;
  }

  if (pendingInitialization) return pendingInitialization;

  const config = { ...DEFAULT_CONFIG, ...options };
  const { supportedLngs } = config;
  const initialization = i18n
    .use(Backend)
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
      ...config,
      detection: {
        // Resolve the first preference before i18next searches for later exact matches.
        convertDetectedLanguage: (tag: string) => (supportedLngs && matchLocale(tag, supportedLngs)) || tag,
        ...config.detection,
      },
    });
  pendingInitialization = initialization;
  try {
    return await initialization;
  } finally {
    if (pendingInitialization === initialization) pendingInitialization = undefined;
  }
};

export { i18n };