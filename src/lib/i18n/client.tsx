"use client";

// Traduction cote client : la langue et son dictionnaire viennent du layout racine.
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_LOCALE, INTL_TAG, type Locale } from "./config";
import { translate, type Dict, type TFn } from "./translate";

type Ctx = { locale: Locale; dict: Dict | null };
const I18nContext = createContext<Ctx>({ locale: DEFAULT_LOCALE, dict: null });

export function I18nProvider({ locale, dict, children }: { locale: Locale; dict: Dict | null; children: ReactNode }) {
  const value = useMemo(() => ({ locale, dict }), [locale, dict]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useLocale(): Locale {
  return useContext(I18nContext).locale;
}

export const useIntlTag = () => INTL_TAG[useLocale()];

export function useT(): TFn {
  const { dict } = useContext(I18nContext);
  return useCallback(
    ((key: string | null | undefined, params?: Parameters<TFn>[1]) =>
      typeof key === "string" ? translate(dict, key, params) : key) as TFn,
    [dict]
  );
}
