// Langues de l'interface. Le francais est la langue source : les textes du code
// sont en francais et servent de cle de traduction (voir translate.ts).
export const LOCALES = ["fr", "en", "es"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "fr";
export const LOCALE_COOKIE = "pk_lang";

export const LOCALE_NAMES: Record<Locale, { short: string; name: string }> = {
  fr: { short: "FR", name: "Français" },
  en: { short: "EN", name: "English" },
  es: { short: "ES", name: "Español" },
};

// Balise Intl pour les dates et les nombres (l'atelier est a Miami : anglais US).
export const INTL_TAG: Record<Locale, string> = { fr: "fr-FR", en: "en-US", es: "es-ES" };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}
