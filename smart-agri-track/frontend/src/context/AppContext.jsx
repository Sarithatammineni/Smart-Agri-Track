import { createContext, useContext, useMemo, useState } from "react";

/**
 * Small shared state used by the assistant and pages: the most recent soil analysis
 * and weather reading that are currently on screen. Nothing is persisted.
 */
const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [lastAnalysis, setLastAnalysis] = useState(null);
  const [lastWeather, setLastWeather] = useState(null);
  const [notice, setNotice] = useState(null);

  const value = useMemo(
    () => ({
      lastAnalysis,
      setLastAnalysis,
      lastWeather,
      setLastWeather,
      notice,
      showNotice: (message, variant = "success") => setNotice({ message, variant, id: Date.now() }),
      clearNotice: () => setNotice(null),
    }),
    [lastAnalysis, lastWeather, notice]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  return useContext(AppContext);
}
