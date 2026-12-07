// Dictionnaires par langue, construits a partir de la table de traduction.
// Cote serveur uniquement : le client recoit le dictionnaire de sa langue en prop
// (ca evite d'embarquer toute la table dans le JavaScript du navigateur).
import type { Locale } from "./config";
import { MESSAGES } from "./messages";
import type { Dict } from "./translate";

const cache = new Map<Locale, Dict | null>();

// Dictionnaire d'une langue (null pour le francais : les cles sont deja du francais).
export function dictionaryFor(locale: Locale): Dict | null {
  if (locale === "fr") return null;
  const hit = cache.get(locale);
  if (hit !== undefined) return hit;
  const idx = locale === "en" ? 1 : 2;
  // Objet "simple" (pas de prototype nul) : il traverse la frontiere serveur -> client.
  const dict: Dict = {};
  for (const row of MESSAGES) {
    const value = row[idx];
    if (value) dict[row[0]] = value;
  }
  cache.set(locale, dict);
  return dict;
}

