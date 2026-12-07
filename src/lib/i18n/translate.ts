// Moteur de traduction (pur : utilisable cote serveur et cote client).
//
// La cle est le texte francais source. Pas d'entree dans le dictionnaire = on
// garde le texte tel quel (francais) : une chaine oubliee reste lisible au lieu
// d'afficher une cle technique. Les valeurs dynamiques sont des {noms} remplaces
// par les parametres.

export type Params = Record<string, string | number | null | undefined>;
export type Dict = Record<string, string>;
// t("texte") -> string ; t(null) -> null (les libelles optionnels passent tels quels).
export type TFn = <T extends string | null | undefined>(key: T, params?: Params) => T extends string ? string : T;

// Index "sans accents ni casse" (cree a la demande) : retrouve "Bandouliere" quand le
// dictionnaire connait "Bandoulière" (les noms d'etapes viennent de la base, ecrits
// avec ou sans accents). Les cles qui se confondent apres normalisation sont ignorees.
const own = (dict: Dict, key: string): string | undefined => (Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : undefined);
const looseIndexes = new WeakMap<Dict, Map<string, string>>();
const loose = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

function looseLookup(dict: Dict, key: string): string | undefined {
  let index = looseIndexes.get(dict);
  if (!index) {
    index = new Map();
    const dup = new Set<string>();
    for (const k of Object.keys(dict)) {
      const n = loose(k);
      if (index.has(n) || dup.has(n)) {
        index.delete(n);
        dup.add(n);
      } else index.set(n, dict[k]);
    }
    looseIndexes.set(dict, index);
  }
  return index.get(loose(key));
}

export function translate(dict: Dict | null, key: string, params?: Params): string {
  if (typeof key !== "string") return key;
  let out = key;
  if (dict) out = own(dict, key) ?? (key.length < 80 ? looseLookup(dict, key) : undefined) ?? key;
  if (params) {
    out = out.replace(/\{(\w+)\}/g, (m, name: string) => {
      const v = params[name];
      return v === undefined || v === null ? "" : String(v);
    });
  }
  return out;
}
