// Traduction cote serveur (composants serveur, server actions, route handlers).
// La langue vient du cookie pk_lang, lu a chaque appel : utilisable dans toute
// fonction appelee pendant une requete. A ne pas appeler au chargement du module.
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, INTL_TAG, LOCALE_COOKIE, isLocale, type Locale } from "./config";
import { dictionaryFor } from "./dictionary";
import { translate, type TFn } from "./translate";

export function getLocale(): Locale {
  const value = cookies().get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

export const getIntlTag = () => INTL_TAG[getLocale()];

export const t: TFn = ((key: string | null | undefined, params?: Parameters<TFn>[1]) =>
  typeof key === "string" ? translate(dictionaryFor(getLocale()), key, params) : key) as TFn;
