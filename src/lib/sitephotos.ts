// Photos du site philipkarto.com -> fiches du catalogue.
//
// Le site est une boutique Shopify : /products.json liste les produits et leurs
// images. Chaque produit est un "DESIGN | Famille - Edition" (ex : « LOVE |
// Neverfull - PK.03 Edition ») et le nom des fichiers dit ce que montre l'image :
//   pk03_love_neverfull_pink_front-view.jpg   -> recto, rose
//   pk03_love_neverfull_pink_back-view.png    -> verso, rose
// Seuls les recto / verso sont repris (pas les photos d'ambiance ni de detail).
//
// Ce module ne fait que lire et rapprocher : l'envoi des photos dans le CRM est
// fait, photo par photo, par l'action importSitePhoto (catalogue/actions.ts).

import { designNameFor, FAMILIES, type FamilyKey } from "./collection";
import { LINE_SHEET_BY_SKU } from "./linesheet";

export const SITE_ORIGIN = "https://philipkarto.com";
// Seules les images hebergees ici sont acceptees a l'import.
export const SITE_CDN_PREFIX = "https://cdn.shopify.com/s/files/1/0753/3405/8296/files/";

export type SiteVariant = {
  sku: string | null;
  option1: string | null;
  option2: string | null;
  option3: string | null;
};
export type SiteProduct = {
  id: number;
  title: string;
  handle: string;
  options?: { name: string; position: number; values: string[] }[];
  variants?: SiteVariant[];
  images: { src: string; position: number }[];
};

export type SiteSide = "front" | "back";
export type SitePhoto = { key: string; src: string; side: SiteSide };

// Lit le flux produits du site (par pages de 250) ; leve une erreur lisible.
export async function fetchSiteProducts(): Promise<SiteProduct[]> {
  const all: SiteProduct[] = [];
  for (let page = 1; page <= 10; page++) {
    let res: Response;
    try {
      res = await fetch(`${SITE_ORIGIN}/products.json?limit=250&page=${page}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new Error("Le site philipkarto.com ne répond pas. Réessaie dans un instant.");
    }
    if (!res.ok) throw new Error(`Le site a répondu ${res.status}.`);
    const json = (await res.json()) as { products?: SiteProduct[] };
    const products = json.products ?? [];
    all.push(...products);
    if (products.length < 250) break;
  }
  return all;
}

// "RAINBOW WINTER |  Speedy - PK.01 Edition" -> { design: "RAINBOW WINTER", family: "speedy" }
export function parseProductTitle(title: string): { design: string; family: FamilyKey } | null {
  const m = /^(.*?)\s*\|\s*(Neverfull|Speedy|Keepall|Birkin)\b/i.exec(title.trim());
  if (!m || !m[1].trim()) return null;
  return { design: m[1].trim(), family: m[2].toLowerCase() as FamilyKey };
}

// Couleur "canonique" : minuscules, tirets, synonymes alignes. Sert a comparer la
// couleur du site (nom de fichier) et celle du CRM (code couleur ou line sheet).
const COLOR_ALIASES: Record<string, string> = {
  cream: "beige",
  kaki: "khaki",
  gray: "grey",
  "black-only": "black",
};
export function canonColor(value: string | null | undefined): string {
  const c = (value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return COLOR_ALIASES[c] ?? c;
}

const CODE_TO_COLOR: Record<string, string> = {
  O: "orange",
  G: "green",
  BL: "blue",
  B: "beige",
  P: "pink",
  BLK: "black",
  K: "khaki",
  Y: "yellow",
  RB: "rainbow",
  GR: "grey",
};

// Couleurs "jokers" cote CRM : le code ne dit pas quelle couleur (design en une
// seule couleur, ancien code sans lettre couleur...). Elles ne correspondent a une
// photo du site que si le produit n'a qu'une seule couleur.
const WILDCARD_COLORS = new Set(["single-color", "none", ""]);

const COLOR_WORDS = new Set([
  "orange", "green", "blue", "beige", "cream", "pink", "black", "khaki", "kaki", "yellow", "grey", "gray",
  "olive", "rainbow", "white", "red", "purple", "brown", "silver", "gold",
]);
const COLOR_FILLERS = new Set(["off", "single", "color", "colour", "multi", "multicolor"]);

// "beige", "white-purple-blue", "single-color" : un jeton de nom de fichier qui est une couleur.
function isColorToken(token: string): boolean {
  const parts = token.toLowerCase().split("-").filter(Boolean);
  return parts.length > 0 && parts.every((p) => COLOR_WORDS.has(p) || COLOR_FILLERS.has(p));
}

export type SiteImageInfo = {
  key: string;
  side: SiteSide;
  color: string; // couleur canonique ("single-color" si le nom n'en dit pas)
  family: FamilyKey | null; // famille de sac lue dans le nom du fichier, si elle y est
  rank: number; // 0 = nom standard ; plus grand = moins fiable (ancien nom, variante -alt)
};

// Noms de fichiers du site (le plus souvent standards, parfois anciens) :
//   pk03_love_neverfull_pink_front-view.jpg            standard
//   pk01_rainbow_speedy_black-grey-off-white_back-view_<uuid>.png   suffixe ajoute
//   keepall_square_painted_beige_frontview.png         irregulier
//   2Speedy-Square-Python-gray-front.jpg               ancien
// Les photos d'ambiance / de detail / de cote (hero, macro, side) sont ignorees.
export function parseImageName(src: string): SiteImageInfo | null {
  const base = decodeURIComponent(src.split("?")[0].split("/").pop() ?? "");
  const stem = base.replace(/\.[a-z0-9]+$/i, "");
  const tokens = stem.split("_");

  const viewIdx = tokens.findIndex((t) => /^(front|back)-?view(-alt)?$/i.test(t));
  let side: SiteSide;
  let color: string | null = null;
  let standard = false;

  if (viewIdx >= 1) {
    side = tokens[viewIdx].toLowerCase().startsWith("front") ? "front" : "back";
    for (let i = viewIdx - 1; i >= 0; i--) {
      if (isColorToken(tokens[i])) {
        color = canonColor(tokens[i]);
        break;
      }
    }
    standard = /^(pk\d\d|metamorphosis)$/i.test(tokens[0]) && /-view/i.test(tokens[viewIdx]);
  } else {
    const words = stem.toLowerCase().split(/[_-]+/);
    const sideWord = words.find((w) => w === "front" || w === "back");
    if (!sideWord) return null;
    side = sideWord as SiteSide;
    for (let i = words.length - 1; i >= 0; i--) {
      if (COLOR_WORDS.has(words[i])) {
        color = canonColor(words[i]);
        break;
      }
    }
  }

  const words = stem.toLowerCase().split(/[_-]+/).map((w) => w.replace(/^\d+/, ""));
  const family = FAMILIES.find((f) => words.includes(f.key))?.key ?? null;
  const alt = /-alt\b/i.test(stem) || (viewIdx >= 0 && /^\d$/.test(tokens[viewIdx + 1] ?? ""));
  return { key: base, side, color: color ?? "single-color", family, rank: (standard ? 0 : 2) + (alt ? 1 : 0) };
}

// Nom du site -> nom du design dans la matrice, quand ils different.
const DESIGN_ALIASES: Record<string, string> = {
  rainbowsummer: "rainbow",
};
const normDesign = (name: string) =>
  name
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/[^a-z0-9]+/g, "");
export const designKeyOf = (name: string) => DESIGN_ALIASES[normDesign(name)] ?? normDesign(name);

export type CatalogPhotoRow = {
  sku: string;
  design: string | null;
  design_name?: string | null;
  color_code: string | null;
  bag_model_id: string | null;
  photo_path: string | null;
  photo_path_back: string | null;
};

export type SiteTarget = { sku: string; design: string; hasFront: boolean; hasBack: boolean };

export type SiteMatch = {
  id: string;
  productTitle: string;
  designName: string; // nom lisible cote CRM (ou celui du site si inconnu)
  family: FamilyKey;
  color: string; // couleur canonique
  front: SitePhoto | null;
  back: SitePhoto | null;
  targets: SiteTarget[];
};

export type SiteUnmatched = { productTitle: string; family: FamilyKey; colors: string[] };

function rowFamily(row: CatalogPhotoRow, modelNameById: Map<string, string>): FamilyKey | null {
  const name = (row.bag_model_id ? modelNameById.get(row.bag_model_id) : undefined)?.toLowerCase();
  const fromModel = name ? FAMILIES.find((f) => name.includes(f.key))?.key : undefined;
  if (fromModel) return fromModel;
  const sil = LINE_SHEET_BY_SKU.get(row.sku)?.silhouette.toLowerCase();
  return FAMILIES.find((f) => f.key === sil)?.key ?? null;
}

function rowColor(row: CatalogPhotoRow): string {
  if (row.color_code && CODE_TO_COLOR[row.color_code]) return CODE_TO_COLOR[row.color_code];
  const sheet = LINE_SHEET_BY_SKU.get(row.sku);
  return sheet ? canonColor(sheet.color) : "none";
}

// References (SKU) des variantes d'un produit qui correspondent a une couleur de
// photo. L'option couleur est celle nommee « Color » ; a defaut, la premiere option
// dont les valeurs ne sont pas des tailles. Produit sans option couleur, ou avec une
// seule couleur : toutes les variantes (il n'y a qu'une couleur de photo a servir).
// Produit multicolore : seules les variantes de la couleur de la photo.
function variantSkus(product: SiteProduct, color: string, onlyColor: boolean): string[] {
  const variants = product.variants ?? [];
  const slots = (v: SiteVariant) => [v.option1, v.option2, v.option3];
  let colorOption = (product.options ?? []).findIndex((o) => /^(colou?r|couleur)$/i.test(o.name));
  if (colorOption < 0) {
    colorOption = [0, 1, 2].find((i) => {
      const values = variants.map((v) => slots(v)[i]).filter((x): x is string => Boolean(x));
      return values.length > 0 && values.every((x) => !/^(\d{2}|PM|MM|GM)$/i.test(x.trim()));
    }) ?? -1;
  }
  const withSku = variants.filter((v) => v.sku);
  if (colorOption < 0) return onlyColor ? withSku.map((v) => v.sku as string) : [];
  const colors = new Set(withSku.map((v) => canonColor(slots(v)[colorOption])));
  if (colors.size <= 1) return withSku.map((v) => v.sku as string);
  return withSku.filter((v) => canonColor(slots(v)[colorOption]) === color).map((v) => v.sku as string);
}

// Rapproche chaque (produit, couleur) du site des codes du catalogue : meme
// design (nom), meme famille de sac, meme couleur. `onlyDesign` (acronyme)
// restreint le resultat a la fiche d'un design.
export function matchSitePhotos(
  products: SiteProduct[],
  rows: CatalogPhotoRow[],
  modelNameById: Map<string, string>,
  onlyDesign?: string | null
): { matches: SiteMatch[]; unmatched: SiteUnmatched[] } {
  const indexed = rows.map((row) => ({
    row,
    designKey: designKeyOf(designNameFor(row.sku, row.design_name) ?? ""),
    designName: designNameFor(row.sku, row.design_name),
    family: rowFamily(row, modelNameById),
    color: rowColor(row),
    design: row.design ?? "",
  }));

  const matches: SiteMatch[] = [];
  const unmatched: SiteUnmatched[] = [];

  for (const product of products) {
    const title = parseProductTitle(product.title);
    if (!title) continue;

    // Photos recto / verso du produit, par couleur. Les galeries du site melangent
    // parfois les familles (la fiche « Diams | Keepall » montre aussi des Speedy) :
    // une photo n'est retenue que si son nom de fichier designe la famille du
    // produit (ou n'en designe aucune). A egalite, le nom standard passe avant un
    // ancien nom ou une variante « -alt », puis l'ordre de la galerie.
    const byColor = new Map<string, { front: (SitePhoto & { rank: number }) | null; back: (SitePhoto & { rank: number }) | null }>();
    const ordered = [...product.images].sort((a, b) => a.position - b.position);
    for (const image of ordered) {
      const info = parseImageName(image.src);
      if (!info) continue;
      if (info.family && info.family !== title.family) continue;
      const slot = byColor.get(info.color) ?? { front: null, back: null };
      const current = slot[info.side];
      if (!current || info.rank < current.rank) slot[info.side] = { key: info.key, src: image.src, side: info.side, rank: info.rank };
      byColor.set(info.color, slot);
    }
    if (byColor.size === 0) continue;

    const keys = new Set([designKeyOf(title.design), designKeyOf(`${title.design} ${title.family}`)]);
    const oneColor = byColor.size === 1;
    let any = false;

    for (const [color, photos] of byColor) {
      // Codes exacts : les references (SKU) que le site porte sur ses variantes.
      const exact = new Set(variantSkus(product, color, oneColor));
      const targets = indexed.filter(
        (r) =>
          (exact.has(r.row.sku) ||
            (keys.has(r.designKey) &&
              r.family === title.family &&
              (r.color === color || (oneColor && WILDCARD_COLORS.has(r.color))))) &&
          (!onlyDesign || r.design === onlyDesign)
      );
      if (targets.length === 0) continue;
      any = true;
      matches.push({
        id: `${product.id}|${color}`,
        productTitle: product.title.replace(/\s+/g, " ").trim(),
        designName: targets[0].designName ?? title.design,
        family: title.family,
        color,
        front: photos.front ? { key: photos.front.key, src: photos.front.src, side: "front" } : null,
        back: photos.back ? { key: photos.back.key, src: photos.back.src, side: "back" } : null,
        targets: targets
          .map((t) => ({
            sku: t.row.sku,
            design: t.design,
            hasFront: Boolean(t.row.photo_path),
            hasBack: Boolean(t.row.photo_path_back),
          }))
          .sort((a, b) => a.sku.localeCompare(b.sku)),
      });
    }
    if (!any && !onlyDesign) {
      unmatched.push({ productTitle: product.title.replace(/\s+/g, " ").trim(), family: title.family, colors: [...byColor.keys()] });
    }
  }

  matches.sort(
    (a, b) =>
      a.designName.localeCompare(b.designName) ||
      FAMILIES.findIndex((f) => f.key === a.family) - FAMILIES.findIndex((f) => f.key === b.family) ||
      a.color.localeCompare(b.color)
  );
  return { matches, unmatched };
}

// Miniature (le CDN Shopify redimensionne a la volee).
export function siteThumb(src: string, width = 360): string {
  return `${src}${src.includes("?") ? "&" : "?"}width=${width}`;
}

// Image a importer : redimensionnee cote CDN (1600 px suffit largement et evite des
// fichiers de 6 Mo).
export function siteImportUrl(src: string): string {
  return siteThumb(src, 1600);
}

export function isAllowedSiteImage(src: string): boolean {
  return src.startsWith(SITE_CDN_PREFIX) && !src.includes("..") && !/[\s<>"]/.test(src);
}

export const colorLabel = (canon: string): string =>
  canon
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" / ") || "—";
