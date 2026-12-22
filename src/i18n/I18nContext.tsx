import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import ar from './ar.json';
import en from './en.json';
import es from './es.json';
import type { Locale } from '../types';

type Dict = typeof ar;

const DICTS: Record<Locale, Dict> = { ar, en, es };
const STORAGE_KEY = 'talabati_locale';

interface I18nContextValue {
  locale: Locale;
  dir: 'rtl' | 'ltr';
  setLocale: (next: Locale) => void;
  t: (path: string) => string;
  currency: string;
  formatMoney: (amountDzd: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  children,
  onLocaleChange,
}: {
  children: ReactNode;
  onLocaleChange?: (locale: Locale) => void;
}) {
  const [locale, setLocaleState] = useState<Locale>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'ar' || saved === 'en' || saved === 'es') return saved;
    } catch {
      // ignore
    }
    return 'ar';
  });

  const dir: 'rtl' | 'ltr' = locale === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
    document.title = locale === 'ar' ? 'طلباتي — Talabati' : 'Talabati — طلباتي';
  }, [locale, dir]);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
    onLocaleChange?.(next);
  };

  const value = useMemo<I18nContextValue>(() => {
    const dict = DICTS[locale];
    const t = (path: string): string => {
      const parts = path.split('.');
      let cur: unknown = dict;
      for (const p of parts) {
        if (cur && typeof cur === 'object' && p in (cur as Record<string, unknown>)) {
          cur = (cur as Record<string, unknown>)[p];
        } else {
          return path;
        }
      }
      return typeof cur === 'string' ? cur : path;
    };

    const currency = dict.currency;
    const formatMoney = (amountDzd: number) =>
      `${Math.round(amountDzd).toLocaleString(locale === 'ar' ? 'en-US' : locale)} ${currency}`;

    return { locale, dir, setLocale, t, currency, formatMoney };
  }, [locale, dir]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
