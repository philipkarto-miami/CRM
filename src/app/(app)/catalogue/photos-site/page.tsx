import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { PageHeader } from "@/components/PageHeader";
import { LinkButton } from "@/components/ui/Button";
import { SitePhotosImporter } from "@/components/SitePhotosImporter";
import { fetchAllRows } from "@/lib/catalogue";
import { FAMILIES } from "@/lib/collection";
import {
  SITE_ORIGIN,
  colorLabel,
  fetchSiteProducts,
  matchSitePhotos,
  type CatalogPhotoRow,
  type SiteProduct,
} from "@/lib/sitephotos";
import { t } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
// Lecture du flux du site : quelques secondes au plus.
export const maxDuration = 60;

// Photos du site philipkarto.com -> codes du catalogue. On montre ce qui a ete
// trouve (recto / verso par design, famille et couleur) ; rien n'est importe sans
// ta validation, et une photo deja en place n'est remplacee que si tu la coches.
export default async function SitePhotosPage({ searchParams }: { searchParams: { design?: string } }) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin" && profile?.role !== "atelier") redirect("/catalogue");

  const supabase = createClient();
  const design = searchParams?.design ? decodeURIComponent(searchParams.design) : null;

  // Nom de design (migration 0036) : si la colonne manque, on relit sans elle (le
  // nom vient alors du line sheet).
  let { rows, error } = await fetchAllRows<CatalogPhotoRow>((from, to) =>
    supabase
      .from("sku_catalog")
      .select("sku, design, design_name, color_code, bag_model_id, photo_path, photo_path_back")
      .order("sku")
      .range(from, to)
  );
  if (error) {
    ({ rows, error } = await fetchAllRows<CatalogPhotoRow>((from, to) =>
      supabase
        .from("sku_catalog")
        .select("sku, design, color_code, bag_model_id, photo_path, photo_path_back")
        .order("sku")
        .range(from, to)
    ));
  }
  const { data: modelRows } = await supabase.from("bag_models").select("id, name");
  const modelNameById = new Map((modelRows ?? []).map((m) => [m.id as string, m.name as string]));

  let products: SiteProduct[] = [];
  let siteError: string | null = null;
  try {
    products = await fetchSiteProducts();
  } catch (e) {
    siteError = e instanceof Error ? e.message : t("Lecture du site impossible.");
  }

  const { matches, unmatched } = matchSitePhotos(
    products,
    rows,
    modelNameById,
    design
  );

  const photoCount = matches.reduce((n, m) => n + (m.front ? 1 : 0) + (m.back ? 1 : 0), 0);
  const back = design ? `/catalogue/design/${encodeURIComponent(design)}` : "/catalogue";

  return (
    <div>
      <PageHeader
        eyebrow={t("Catalogue")}
        title={design ? t("Photos du site · PK{design}", { design }) : t("Photos du site")}
        action={
          <LinkButton href={back} variant="secondary">
            ← {design ? t("PK{design}", { design }) : t("Codes PK")}
          </LinkButton>
        }
      />
      <p className="-mt-4 mb-6 max-w-2xl text-sm text-paper/55">
        {t("Les recto et verso publiés sur")}{" "}
        <a href={SITE_ORIGIN} target="_blank" rel="noreferrer" className="text-gold underline underline-offset-2">
          {t("philipkarto.com")}
        </a>
        {t(", rapprochés des codes du catalogue par design, modèle et couleur. Les photos sont copiées dans le CRM : elles restent là si le site change.")}
      </p>

      {error && (
        <p className="mb-4 rounded-sm border border-danger bg-danger/5 px-3.5 py-2.5 text-xs text-danger">
          {t("Impossible de lire le catalogue :")} {error}
        </p>
      )}
      {siteError && (
        <p className="mb-4 rounded-sm border border-danger bg-danger/5 px-3.5 py-2.5 text-sm text-danger">{siteError}</p>
      )}

      {!siteError && !error && (
        <>
          <p className="mb-5 text-xs text-paper/45">
            {products.length} {products.length > 1 ? t("produits") : t("produit")} {t("lus sur le site ·")} {matches.length} {matches.length > 1 ? t("correspondances") : t("correspondance")} · {photoCount} {photoCount > 1 ? t("photos") : t("photo")}
          </p>

          {matches.length === 0 ? (
            <p className="py-8 text-center text-sm text-paper/45">
              {t("Aucune photo du site ne correspond")} {design ? t("à ce design") : t("aux codes du catalogue")}.
            </p>
          ) : (
            <SitePhotosImporter
              matches={matches.map((m) => ({
                id: m.id,
                designName: m.designName,
                familyLabel: FAMILIES.find((f) => f.key === m.family)?.label ?? m.family,
                colorLabel: t(colorLabel(m.color)),
                front: m.front,
                back: m.back,
                targets: m.targets,
              }))}
            />
          )}

          {unmatched.length > 0 && (
            <details className="mt-8 rounded-sm border border-line p-3.5">
              <summary className="cursor-pointer text-xs text-paper/60">
                {unmatched.length} {unmatched.length > 1 ? t("produits") : t("produit")} {t("du site sans code correspondant")}
              </summary>
              <ul className="mt-3 space-y-1 text-xs text-paper/55">
                {unmatched.map((u) => (
                  <li key={u.productTitle}>
                    {u.productTitle} <span className="text-paper/35">· {u.colors.map(colorLabel).join(", ")}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[11px] text-paper/40">
                {t("Design absent du catalogue (ex : capsules sans code PK) ou nom différent. Crée le design depuis")}{" "}
                <Link href="/catalogue/new" className="underline underline-offset-2">
                  {t("Nouveau design")}
                </Link>{" "}
                {t("puis relance.")}
              </p>
            </details>
          )}
        </>
      )}
    </div>
  );
}
