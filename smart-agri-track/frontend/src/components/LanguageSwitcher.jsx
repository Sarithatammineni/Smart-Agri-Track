import { useId } from "react";
import { useI18n } from "../context/LanguageContext";

/**
 * Language picker. The label is a native <select> so it works with keyboard and screen
 * readers, and the choice is stored in localStorage by LanguageProvider.
 */
export default function LanguageSwitcher({ compact = false }) {
  const { language, setLanguage, t, languages } = useI18n();
  const id = useId();

  return (
    <div className={compact ? "language-switcher compact" : "language-switcher"}>
      <label htmlFor={id} className={compact ? "sr-only" : "language-label"}>
        {t("Language")}
      </label>
      <select
        id={id}
        value={language}
        onChange={(event) => setLanguage(event.target.value)}
        aria-label={t("Change language")}
        className="language-select"
      >
        {languages.map((option) => (
          <option key={option.code} value={option.code} lang={option.code}>
            {option.native}
          </option>
        ))}
      </select>
    </div>
  );
}
