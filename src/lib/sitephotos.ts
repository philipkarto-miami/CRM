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

export type SiteProduct = { id: number; title: string; handle: string; images: { src: string; position: number }[] };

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

type SiteImageInfo = { color: string; side: SiteSide };

// "pk03_love_neverfull_pink_front-view" -> { color: "pink", side: "front" }
export function parseImageName(src: string): (SiteImageInfo & { key: string }) | null {
  const base = decodeURIComponent(src.split("?")[0].split("/").pop() ?? "");
  const stem = base.replace(/\.[a-z0-9]+$/i, "");
  const tokens = stem.split("_");
  if (tokens.length < 3) return null;
  const view = /^(front|back)-view/i.exec(tokens[tokens.length - 1]);
  if (!view) return null;
  return { key: base, color: canonColor(tokens[tokens.length - 2]), side: view[1].toLowerCase() as SiteSide };
}

// Nom du site -> nom du design dans la matrice, quand ils different.
const DESIGN_ALIASES: Record<string, string> = {
  rainbowsummer: "rainbow",
};
const normDesign = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "");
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

    // Photos recto / verso du produit, par couleur (la premiere de chaque cote).
    const byColor = new Map<string, { front: SitePhoto | null; back: SitePhoto | null }>();
    const ordered = [...product.images].sort((a, b) => a.position - b.position);
    for (const image of ordered) {
      const info = parseImageName(image.src);
      if (!info) continue;
      const slot = byColor.get(info.color) ?? { front: null, back: null };
      if (!slot[info.side]) slot[info.side] = { key: info.key, src: image.src, side: info.side };
      byColor.set(info.color, slot);
    }
    if (byColor.size === 0) continue;

    const key = designKeyOf(title.design);
    const oneColor = byColor.size === 1;
    let any = false;

    for (const [color, photos] of byColor) {
      const targets = indexed.filter(
        (r) =>
          r.designKey === key &&
          r.family === title.family &&
          (r.color === color || (oneColor && WILDCARD_COLORS.has(r.color))) &&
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
        front: photos.front,
        back: photos.back,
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
