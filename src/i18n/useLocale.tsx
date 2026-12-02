'use client';
import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { Locale, messages, t as translate } from './messages';

interface LocaleCtx {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (k: keyof typeof messages.ar) => string;
  dir: 'rtl' | 'ltr';
}

const Ctx = createContext<LocaleCtx | null>(null);
const LS_KEY = 'sbdma-locale';

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('ar');

  useEffect(() => {
    const saved = localStorage.getItem(LS_KEY) as Locale | null;
    if (saved === 'ar' || saved === 'en') setLocaleState(saved);
    else {
      const browserIsEn = navigator.language?.toLowerCase().startsWith('en');
      setLocaleState(browserIsEn ? 'en' : 'ar');
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
  }, [locale]);

  const setLocale = (l: Locale) => {
    setLocaleState(l);
    localStorage.setItem(LS_KEY, l);
  };

  return (
    <Ctx.Provider value={{ locale, setLocale, t: (k) => translate(locale, k), dir: locale === 'ar' ? 'rtl' : 'ltr' }}>
      {children}
    </Ctx.Provider>
  );
}

export function useLocale(): LocaleCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useLocale must be inside LocaleProvider');
  return ctx;
}
