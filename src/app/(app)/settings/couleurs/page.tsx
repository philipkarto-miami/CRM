import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { PageHeader } from "@/components/PageHeader";
import { SavedToast } from "@/components/SavedToast";
import { Button } from "@/components/ui/Button";
import { MIGRATION_0029_MESSAGE, deriveDesign, fetchAllRows } from "@/lib/catalogue";
import { SKU_COLORS } from "@/lib/sku";
import { t } from "@/lib/i18n/server";
import { saveLegacyColors } from "../actions";

type Row = { sku: string; design?: string | null; color_code?: string | null; photo_path: string | null; edition: string | null };
type NameRow = { sku: string; design_name: string | null };

type Entry = {
  design: string;
  name: string | null;
  edition: string | null;
  codes: string[];
  // Codes de la fiche qui n'ont pas encore de couleur (seuls ceux-là seront renseignés).
  uncolored: string[];
  photoPath: string | null;
};

// Réglages > Couleurs des anciens codes : pour chaque fiche qui a une photo et dont
// les codes n'ont pas de couleur (anciens codes PKDIAMSGR30...), on choisit la vraie
// couleur en regardant la photo. Seule la couleur est écrite : les codes PK et les
// acronymes ne sont jamais modifiés (voir la migration 0038).
export default async function LegacyColorsPage({ searchParams }: { searchParams: { error?: string } }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin") redirect("/dashboard");

  const supabase = createClient();
  const { rows, error } = await fetchAllRows<Row>((from, to) =>
    supabase.from("sku_catalog").select("sku, design, color_code, edition, photo_path").order("sku").range(from, to)
  );
  const { rows: nameRows } = await fetchAllRows<NameRow>((from, to) =>
    supabase.from("sku_catalog").select("sku, design_name").order("sku").range(from, to)
  );
  const nameBySku = new Map(nameRows.map((r) => [r.sku, r.design_name]));

  const byDesign = new Map<string, Entry>();
  for (const row of rows) {
    const design = row.design ?? deriveDesign(row.sku);
    const entry =
      byDesign.get(design) ?? { design, name: null, edition: null, codes: [], uncolored: [], photoPath: null };
    entry.codes.push(row.sku);
    if (row.color_code == null) entry.uncolored.push(row.sku);
    entry.name = entry.name ?? nameBySku.get(row.sku) ?? null;
    entry.edition = entry.edition ?? row.edition;
    entry.photoPath = entry.photoPath ?? row.photo_path;
    byDesign.set(design, entry);
  }

  const todo = [...byDesign.values()].filter((e) => e.uncolored.length > 0);
  const entries = todo.filter((e) => e.photoPath).sort((a, b) => a.design.localeCompare(b.design));
  const withoutPhoto = todo.length - entries.length;

  const photoUrls = new Map<string, string>();
  const paths = [...new Set(entries.map((e) => e.photoPath).filter((p): p is string => Boolean(p)))];
  if (paths.length > 0) {
    const { data } = await supabase.storage.from("sku-photos").createSignedUrls(paths, 3600);
    for (const item of data ?? []) {
      if (item.path && item.signedUrl) photoUrls.set(item.path, item.signedUrl);
    }
  }

  return (
    <div>
      <SavedToast />
      <PageHeader eyebrow={t("Parametres")} title={t("Couleurs des anciens codes")} />
      <p className="-mt-4 mb-6 max-w-2xl text-sm text-paper/55">
        {t("Choisis la vraie couleur sous chaque photo. Seule la couleur est enregistrée : les codes PK et les acronymes ne sont jamais modifiés, et aucun nouveau code n'est créé. Les fiches où tu ne choisis rien restent comme elles sont.")}
      </p>

      {searchParams?.error && <p className="mb-4 text-sm text-danger">{t("Erreur :")} {searchParams.error}</p>}
      {error && (
        <p className="mb-4 rounded-sm border border-line bg-gold/5 px-3.5 py-2.5 text-sm text-paper/70">
          {t(MIGRATION_0029_MESSAGE)}
        </p>
      )}

      {!error && entries.length === 0 && (
        <p className="card rounded-sm p-6 text-sm text-paper/60">
          {t("Aucune fiche avec photo n'attend de couleur.")}
        </p>
      )}

      {!error && entries.length > 0 && (
        <form action={saveLegacyColors}>
          <p className="mb-4 text-xs uppercase tracking-widest2 text-paper/40">
            {t("{n} fiche(s) avec photo sans couleur", { n: entries.length })}
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {entries.map((entry) => {
              const url = entry.photoPath ? photoUrls.get(entry.photoPath) : undefined;
              const shown = entry.codes.slice(0, 6).join(", ") + (entry.codes.length > 6 ? ` +${entry.codes.length - 6}` : "");
              return (
                <fieldset key={entry.design} className="card rounded-sm p-4">
                  <div className="flex gap-4">
                    <div className="flex h-36 w-36 shrink-0 items-center justify-center overflow-hidden bg-white">
                      {url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={url} alt="" loading="lazy" className="h-full w-full object-contain" />
                      ) : (
                        <span className="text-xs text-paper/30">{t("Pas de photo")}</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <legend className="float-left w-full text-sm text-paper">{entry.name ?? `PK${entry.design}`}</legend>
                      <p className="clear-both mt-1 text-xs text-paper/50">PK{entry.design}</p>
                      <p className="mt-1 break-words text-[0.7rem] text-paper/40">{shown}</p>
                      <p className="mt-1 text-[0.7rem] text-paper/40">
                        {t("{n} code(s) sans couleur", { n: entry.uncolored.length })}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <label className="cursor-pointer">
                      <input type="radio" name={`c:${entry.design}`} value="" defaultChecked className="peer sr-only" />
                      <span className="inline-flex items-center border border-line px-2 py-1 text-xs text-paper/40 transition-colors hover:border-gold peer-checked:border-paper/40 peer-checked:text-paper/70 peer-focus-visible:ring-1 peer-focus-visible:ring-gold">
                        {t("Ne pas changer")}
                      </span>
                    </label>
                    {SKU_COLORS.map((c) => (
                      <label key={c.code} className="cursor-pointer">
                        <input type="radio" name={`c:${entry.design}`} value={c.code} className="peer sr-only" />
                        <span className="inline-flex items-center gap-1.5 border border-line px-2 py-1 text-xs text-paper/70 transition-colors hover:border-gold peer-checked:border-gold peer-checked:bg-gold/10 peer-checked:text-paper peer-focus-visible:ring-1 peer-focus-visible:ring-gold">
                          <span
                            className="inline-block h-3 w-3 rounded-full border border-black/10"
                            style={{ background: c.swatch }}
                          />
                          {t(c.label)}
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              );
            })}
          </div>

          {withoutPhoto > 0 && (
            <p className="mt-4 text-xs text-paper/40">
              {t("{n} autre(s) fiche(s) sans couleur n'ont pas de photo et ne sont pas listées ici.", { n: withoutPhoto })}
            </p>
          )}

          <div className="sticky bottom-0 -mx-4 mt-6 border-t border-line bg-ink/95 px-4 py-3 backdrop-blur md:-mx-10 md:px-10">
            <Button type="submit">{t("Enregistrer les couleurs choisies")}</Button>
          </div>
        </form>
      )}
    </div>
  );
}
