"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

export type Locale = "de" | "en";

const LocaleCtx = createContext<{ locale: Locale; setLocale: (l: Locale) => void }>({ locale: "de", setLocale: () => {} });

/**
 * Deutsch ist die Hauptsprache, Englisch die zweite. Texte stehen direkt im
 * Code als Paar: t("Kinder", "Children"). So bleibt jede Übersetzung neben
 * dem Original und kann nicht verloren gehen.
 */
export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("de");
  useEffect(() => {
    const m = document.cookie.match(/(?:^|;\s*)kp_lang=(de|en)/);
    if (m) setLocaleState(m[1] as Locale);
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const setLocale = useCallback((l: Locale) => {
    document.cookie = `kp_lang=${l}; Path=/; Max-Age=31536000; SameSite=Lax`;
    setLocaleState(l);
  }, []);
  return <LocaleCtx.Provider value={{ locale, setLocale }}>{children}</LocaleCtx.Provider>;
}

export function useLocale() {
  return useContext(LocaleCtx);
}

export function useT() {
  const { locale } = useContext(LocaleCtx);
  return useCallback((de: string, en: string) => (locale === "en" ? en : de), [locale]);
}
