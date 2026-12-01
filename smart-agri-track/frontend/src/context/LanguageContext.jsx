import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { LANGUAGES, TRANSLATIONS } from "../i18n/translations";

const STORAGE_KEY = "language";
const DEFAULT_LANGUAGE = "en";

const LanguageContext = createContext(null);

function readStoredLanguage() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return LANGUAGES.some((l) => l.code === stored) ? stored : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(readStoredLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      /* storage can be unavailable in private mode; the session still works */
    }
  }, [language]);

  const setLanguage = useCallback((code) => {
    if (LANGUAGES.some((l) => l.code === code)) setLanguageState(code);
  }, []);

  /**
   * t("Dashboard") → translated label, or the English source if no entry exists.
   * A second argument supplies the fallback for strings that come from the API.
   */
  const t = useCallback(
    (key, fallback) => {
      if (language === DEFAULT_LANGUAGE) return fallback ?? key;
      const table = TRANSLATIONS[language] || {};
      return table[key] ?? fallback ?? key;
    },
    [language]
  );

  const value = useMemo(
    () => ({ language, setLanguage, t, languages: LANGUAGES }),
    [language, setLanguage, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useI18n() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useI18n must be used inside LanguageProvider");
  return context;
}
