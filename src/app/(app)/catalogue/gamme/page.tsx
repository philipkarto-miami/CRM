import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/PageHeader";
import { LinkButton } from "@/components/ui/Button";
import { fetchAllRows, deriveDesign, fetchCollection } from "@/lib/catalogue";
import { checkAvailability, describeAvailability } from "@/lib/collection";
import { LINE_SHEET_BY_SKU, LINE_SHEET_CODES, codesOutsideLineSheet, lookalikeCode } from "@/lib/linesheet";
import { checkRecipe, executionInfo, executionLabel, stepCodeLabel } from "@/lib/execution";
import { t } from "@/lib/i18n/server";

type Row = {
  sku: string;
  design: string | null;
  color_code: string | null;
  steps: Record<string, number | string> | null;
};
type LineRow = { sku: string; execution: string | null; max_units: number | null };
type NamedRow = { sku: string; design_name: string | null; bag_model_id: string | null };

// Gamme 2027 : le line sheet (inventaire des codes vendus aux acheteurs)
// compare au catalogue du CRM. Lecture seule : rien n'est cree ni renomme ici.
export default async function GammePage() {
  const supabase = createClient();

  const [catalog, line, collection, named, { data: modelRows }] = await Promise.all([
    fetchAllRows<Row>((from, to) =>
      supabase.from("sku_catalog").select("sku, design, color_code, steps").order("sku").range(from, to)
    ),
    // Colonnes de la migration 0035 : lues a part (erreur ignoree = pas encore appliquee).
    fetchAllRows<LineRow>((from, to) =>
      supabase.from("sku_catalog").select("sku, execution, max_units").order("sku").range(from, to)
    ),
    // Matrice des editions et noms de design (migration 0036) : lus a part.
    fetchCollection(supabase),
    fetchAllRows<NamedRow>((from, to) =>
      supabase.from("sku_catalog").select("sku, design_name, bag_model_id").order("sku").range(from, to)
    ),
    supabase.from("bag_models").select("id, name, base_size"),
  ]);
  const migrationMissing = Boolean(line.error);
  const lineBySku = new Map(line.rows.map((r) => [r.sku, r]));

  const skus = catalog.rows.map((r) => r.sku);
  const skuSet = new Set(skus);
  const missing = LINE_SHEET_CODES.filter((c) => !skuSet.has(c.sku));
  const outside = codesOutsideLineSheet(skus);

  // Ecarts recette / execution, regroupes par design + couleur + ecart.
  type Gap = { design: string; color: string | null; execution: string; text: string; codes: string[] };
  const gaps = new Map<string, Gap>();
  for (const r of catalog.rows) {
    const execution = lineBySku.get(r.sku)?.execution ?? LINE_SHEET_BY_SKU.get(r.sku)?.execution ?? null;
    const info = executionInfo(execution);
    if (!info) continue;
    const { missing: miss, unexpected } = checkRecipe(execution, Object.keys(r.steps ?? {}));
    const parts: string[] = [];
    if (miss.length) parts.push(t("manque {steps}", { steps: miss.map((c) => t(stepCodeLabel(c))).join(", ") }));
    if (unexpected.length) parts.push(t("en trop : {steps}", { steps: unexpected.map((c) => t(stepCodeLabel(c))).join(", ") }));
    if (parts.length === 0) continue;
    const design = r.design ?? deriveDesign(r.sku);
    const text = parts.join(" · ");
    const key = `${design}|${r.color_code ?? ""}|${text}`;
    const gap = gaps.get(key) ?? { design, color: r.color_code, execution: t(info.label), text, codes: [] };
    gap.codes.push(r.sku);
    gaps.set(key, gap);
  }
  const gapList = [...gaps.values()].sort((a, b) => a.design.localeCompare(b.design) || (a.color ?? "").localeCompare(b.color ?? ""));

  // Plafonds de production : sacs deja attribues a chaque code plafonne.
  const capped = line.rows.filter((r) => r.max_units).sort((a, b) => a.sku.localeCompare(b.sku));
  const used = new Map<string, number>();
  if (capped.length > 0) {
    const { data } = await supabase
      .from("bags")
      .select("sku")
      .in(
        "sku",
        capped.map((r) => r.sku)
      );
    for (const b of data ?? []) used.set(b.sku as string, (used.get(b.sku as string) ?? 0) + 1);
  }

  // Gamme officielle (matrice) comparee aux modeles presents au catalogue, par design.
  const modelById = new Map((modelRows ?? []).map((m) => [m.id as string, { name: m.name as string, baseSize: (m.base_size as string | null) ?? null }]));
  const modelsByName = new Map<string, { name: string; baseSize: string | null }[]>();
  for (const r of named.rows) {
    if (!r.design_name || !r.bag_model_id) continue;
    const model = modelById.get(r.bag_model_id);
    if (!model) continue;
    const list = modelsByName.get(r.design_name) ?? [];
    if (!list.some((m) => m.name === model.name && m.baseSize === model.baseSize)) list.push(model);
    modelsByName.set(r.design_name, list);
  }
  const matrixRows = collection.map((d) => ({
    design: d,
    present: named.rows.some((r) => r.design_name === d.name),
    ...checkAvailability(d.availability, modelsByName.get(d.name) ?? []),
  }));
  const matrixGaps = matrixRows.filter((r) => r.missing.length > 0 || r.extra.length > 0).length;

  const missingByEdition = new Map<string, typeof missing>();
  for (const c of missing) missingByEdition.set(c.edition, [...(missingByEdition.get(c.edition) ?? []), c]);

  const stat = (label: string, value: number | string, tone?: "warn") => (
    <div className="card rounded-sm p-4">
      <p className="text-[11px] uppercase tracking-widest2 text-paper/45">{t(label)}</p>
      <p className={`mt-1 font-serif text-3xl ${tone === "warn" ? "text-gold" : "text-paper"}`}>{value}</p>
    </div>
  );

  return (
    <div>
      <PageHeader
        eyebrow={t("Catalogue")}
        title={t("Gamme 2027")}
        action={
          <LinkButton href="/catalogue" variant="secondary">
            {t("← Codes PK")}
          </LinkButton>
        }
      />
      <p className="-mt-4 mb-6 max-w-2xl text-sm text-paper/55">
        {t("Le line sheet 2027 (les codes présentés aux acheteurs) comparé au catalogue de l'atelier. Lecture seule : rien n'est créé ni renommé depuis cette page.")}
      </p>

      {catalog.error && (
        <p className="mb-4 rounded-sm border border-danger bg-danger/5 px-3.5 py-2.5 text-xs text-danger">
          {t("Impossible de lire le catalogue :")} {catalog.error}
        </p>
      )}
      {!catalog.error && migrationMissing && (
        <p className="mb-4 rounded-sm border border-line bg-gold/5 px-3.5 py-2.5 text-xs text-paper/70">
          {t("La migration 0035_ligne_collection.sql n'est pas encore appliquée dans Supabase : les exécutions viennent alors du line sheet directement, et les plafonds ne s'affichent pas.")}
        </p>
      )}

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {stat("Codes du line sheet", LINE_SHEET_CODES.length)}
        {stat("Déjà au catalogue", LINE_SHEET_CODES.length - missing.length)}
        {stat("Manquants", missing.length, missing.length > 0 ? "warn" : undefined)}
        {stat("Recettes à revoir", gapList.length, gapList.length > 0 ? "warn" : undefined)}
        {collection.length > 0 && stat("Designs à compléter", matrixGaps, matrixGaps > 0 ? "warn" : undefined)}
      </div>

      {collection.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-1 font-serif text-xl text-paper">{t("Matrice des éditions et catalogue")}</h2>
          <p className="mb-4 text-xs text-paper/55">
            {t("Pour chaque design de la collection, les modèles vendus comparés à ceux qui existent au catalogue. La matrice se règle dans Réglages > Collection ; les modèles manquants se créent depuis la fiche du design.")}
          </p>
          <div className="card overflow-x-auto rounded-sm">
            <table className="w-full text-left text-sm">
              <tbody>
                {matrixRows.map(({ design, present, missing: miss, extra }) => (
                  <tr key={design.id} className="border-b border-line/60 align-top last:border-0">
                    <td className="whitespace-nowrap px-3 py-2 text-paper/85">{design.name}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs text-paper/45">{design.edition}</td>
                    <td className="px-3 py-2 text-xs text-paper/55">{describeAvailability(design.availability)}</td>
                    <td className="px-3 py-2 text-xs">
                      {!present ? (
                        <span className="text-gold">{t("pas encore au catalogue")}</span>
                      ) : miss.length === 0 && extra.length === 0 ? (
                        <span className="text-paper/60">{t("✓ complet")}</span>
                      ) : (
                        <>
                          {miss.length > 0 && <span className="text-gold">{t("manque")} {miss.join(", ")}</span>}
                          {miss.length > 0 && extra.length > 0 && " · "}
                          {extra.length > 0 && <span className="text-paper/55">{t("en plus")} {extra.join(", ")}</span>}
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="mb-10">
        <h2 className="mb-1 font-serif text-xl text-paper">{t("Codes manquants au catalogue")}</h2>
        <p className="mb-4 text-xs text-paper/55">
          {t("Vendus dans le line sheet mais absents du CRM : impossible de leur attribuer un sac tant qu'ils n'existent pas. Crée-les depuis « Nouveau design » (l'exécution pré-remplit la recette).")}
        </p>
        {missing.length === 0 ? (
          <p className="text-sm text-paper/45">{t("Aucun : tous les codes du line sheet existent.")}</p>
        ) : (
          [...missingByEdition].map(([edition, items]) => (
            <div key={edition} className="mb-5">
              <p className="mb-2 text-xs uppercase tracking-widest2 text-gold">
                {edition} <span className="text-paper/45">· {items.length}</span>
              </p>
              <div className="card overflow-x-auto rounded-sm">
                <table className="w-full text-left text-sm">
                  <tbody>
                    {items.map((c) => {
                      const near = lookalikeCode(c.sku, skuSet);
                      return (
                        <tr key={c.sku} className="border-b border-line/60 last:border-0">
                          <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-paper/85">{c.sku}</td>
                          <td className="px-3 py-2 text-paper/70">
                            {c.model} · {c.silhouette} {c.size}
                          </td>
                          <td className="px-3 py-2 text-paper/55">{c.color}</td>
                          <td className="px-3 py-2 text-paper/55">{t(executionLabel(c.execution))}</td>
                          <td className="px-3 py-2 text-xs text-gold">
                            {near && (
                              <Link href={`/catalogue/${encodeURIComponent(near)}`} className="hover:underline">
                                {t("proche de")} {near} {t("(à vérifier)")}
                              </Link>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        )}
      </section>

      <section className="mb-10">
        <h2 className="mb-1 font-serif text-xl text-paper">{t("Recettes qui ne correspondent pas à l'exécution")}</h2>
        <p className="mb-4 text-xs text-paper/55">
          {t("Une étape attendue manque, ou une étape inattendue est cochée. Avertissement seulement : une recette peut être voulue ainsi. Corrige-la depuis la fiche du design.")}
        </p>
        {gapList.length === 0 ? (
          <p className="text-sm text-paper/45">{t("Aucun écart.")}</p>
        ) : (
          <div className="card overflow-x-auto rounded-sm">
            <table className="w-full text-left text-sm">
              <tbody>
                {gapList.map((g) => (
                  <tr key={`${g.design}|${g.color}|${g.text}`} className="border-b border-line/60 last:border-0">
                    <td className="whitespace-nowrap px-3 py-2">
                      <Link
                        href={`/catalogue/design/${encodeURIComponent(g.design)}`}
                        className="text-paper/85 hover:text-gold"
                      >
                        {t("PK")}{g.design}
                      </Link>
                      {g.color && <span className="ml-1.5 text-xs text-paper/45">{g.color}</span>}
                    </td>
                    <td className="px-3 py-2 text-paper/55">{g.execution}</td>
                    <td className="px-3 py-2 text-gold">{g.text}</td>
                    <td className="px-3 py-2 text-xs text-paper/45">
                      {g.codes.length} {g.codes.length > 1 ? t("codes") : t("code")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {capped.length > 0 && (
        <section className="mb-10">
          <h2 className="mb-1 font-serif text-xl text-paper">{t("Plafonds de production")}</h2>
          <p className="mb-4 text-xs text-paper/55">
            {t("Capsules et éditions limitées : au plafond, le code ne peut plus être attribué à un sac.")}
          </p>
          <div className="card overflow-x-auto rounded-sm">
            <table className="w-full text-left text-sm">
              <tbody>
                {capped.map((r) => {
                  const n = used.get(r.sku) ?? 0;
                  const full = n >= (r.max_units as number);
                  return (
                    <tr key={r.sku} className="border-b border-line/60 last:border-0">
                      <td className="px-3 py-2 font-mono text-xs text-paper/85">
                        <Link href={`/catalogue/${encodeURIComponent(r.sku)}`} className="hover:text-gold">
                          {r.sku}
                        </Link>
                      </td>
                      <td className={`px-3 py-2 ${full ? "text-gold" : "text-paper/65"}`}>
                        {n} / {r.max_units}
                        {full ? (" · " + t("complet")) : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="mb-10">
        <h2 className="mb-1 font-serif text-xl text-paper">{t("Au catalogue, hors line sheet")}</h2>
        <p className="mb-3 text-xs text-paper/55">
          {outside.length} {outside.length > 1 ? t("codes") : t("code")} {t("(anciens codes, archives, essais). Information : rien à corriger.")}
        </p>
        {outside.length > 0 && (
          <details className="card rounded-sm p-3">
            <summary className="cursor-pointer text-xs text-paper/60">{t("Voir la liste")}</summary>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {outside.map((sku) => (
                <Link
                  key={sku}
                  href={`/catalogue/${encodeURIComponent(sku)}`}
                  className="rounded-sm border border-line px-1.5 py-0.5 font-mono text-[11px] text-paper/65 hover:border-gold"
                >
                  {sku}
                </Link>
              ))}
            </div>
          </details>
        )}
      </section>
    </div>
  );
}
