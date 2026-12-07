import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updateSkuCatalogEntry, deleteSkuCatalogEntry } from "../actions";
import { FormRow, Input, Select, Textarea } from "@/components/ui/Field";
import { ConfirmSubmitButton } from "@/components/ConfirmSubmitButton";
import { Card, CardTitle } from "@/components/ui/Card";
import { SavedToast } from "@/components/SavedToast";
import { deriveDesign } from "@/lib/catalogue";
import type { BagModel, SkuCatalog } from "@/types/database";
import { t } from "@/lib/i18n/server";

// Fiche d'un code PK precis : identite du produit uniquement (edition, modele,
// photos, description). La recette de fabrication est commune a tous les codes
// d'une couleur : elle se regle dans la fiche du design.
export default async function SkuCatalogDetailPage({ params }: { params: { sku: string } }) {
  const supabase = createClient();
  const [{ data: entry }, { data: models }, { count: bagsInUse }] = await Promise.all([
    supabase.from("sku_catalog").select("*").eq("sku", params.sku).single(),
    supabase.from("bag_models").select("*, brands(name)").order("sort_order"),
    supabase.from("bags").select("id", { count: "exact", head: true }).eq("sku", params.sku),
  ]);

  if (!entry) notFound();

  const typedEntry = entry as SkuCatalog;
  let photoUrl: string | null = null;
  if (typedEntry.photo_path) {
    const { data } = await supabase.storage.from("sku-photos").createSignedUrl(typedEntry.photo_path, 3600);
    photoUrl = data?.signedUrl ?? null;
  }
  let photoBackUrl: string | null = null;
  if (typedEntry.photo_path_back) {
    const { data } = await supabase.storage.from("sku-photos").createSignedUrl(typedEntry.photo_path_back, 3600);
    photoBackUrl = data?.signedUrl ?? null;
  }

  const design = typedEntry.design ?? deriveDesign(typedEntry.sku);
  const designUrl = `/catalogue/design/${encodeURIComponent(design)}`;

  const updateWithSku = updateSkuCatalogEntry.bind(null, typedEntry.sku);
  const deleteWithSku = deleteSkuCatalogEntry.bind(null, typedEntry.sku);

  return (
    <form action={updateWithSku} className="pb-20">
      <SavedToast />
      <p className="text-xs uppercase tracking-widest2 text-gold">
        <Link href="/catalogue" className="text-paper/45 hover:text-gold">
          {t("Catalogue")}
        </Link>
        <span className="text-paper/45"> / </span>
        <Link
          href={designUrl}
          className="text-paper/45 hover:text-gold"
          title={t("Gérer les modèles, couleurs et recettes de ce design")}
        >
          {t("PK")}{design}
        </Link>
        <span className="text-paper/45"> / </span>
        {typedEntry.sku}
      </p>
      <div className="mt-0.5 flex items-baseline gap-3">
        <h2 className="font-serif text-2xl text-paper">{typedEntry.sku}</h2>
        {(bagsInUse ?? 0) > 0 && (
          <Link href={`/bags?q=${typedEntry.sku}`} className="text-xs text-gold underline">
            {t("utilise par")} {bagsInUse} {(bagsInUse ?? 0) > 1 ? t("sacs") : t("sac")} {t("en cours")}
          </Link>
        )}
      </div>

      <div className="mt-5 max-w-2xl">
        <div className="card rounded-sm p-5">
          <h3 className="mb-3.5 font-serif text-[17px] text-paper">{t("Identite produit")}</h3>
          <div className="grid grid-cols-2 gap-3">
            <FormRow label={t("SKU")}>
              <Input value={typedEntry.sku} disabled />
            </FormRow>
            <FormRow label={t("Edition")}>
              <Input name="edition" defaultValue={typedEntry.edition ?? ""} placeholder={t("PK.03")} />
            </FormRow>
          </div>

          <div className="mt-3.5">
            <FormRow label={t("Modele fournisseur transforme")}>
              <Select name="bag_model_id" required defaultValue={typedEntry.bag_model_id ?? ""}>
                <option value="">—</option>
                {(models as (BagModel & { brands: { name: string } | null })[] | null)?.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.brands?.name} {m.name} {m.base_size}
                  </option>
                ))}
              </Select>
            </FormRow>
            <p className="mt-1 text-[11px] text-paper/50">{t("Un SKU = un seul modele / taille")}</p>
          </div>

          <div className="mt-3.5">
            <p className="mb-1.5 text-xs text-paper/55">{t("Photos")}</p>
            <div className="flex gap-3">
              {[
                { label: t("Recto"), url: photoUrl },
                { label: t("Verso"), url: photoBackUrl },
              ].map((photo) => (
                <div
                  key={photo.label}
                  className="flex aspect-square w-24 items-center justify-center overflow-hidden rounded-sm border border-line bg-bone/60 p-1.5 text-center text-[10px] text-paper/45"
                >
                  {photo.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photo.url} alt={photo.label} className="h-full w-full object-cover" />
                  ) : (
                    photo.label
                  )}
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-paper/50">
              {t("Les photos sont communes à un groupe de modèles (ex : Speedy 35 et 40) dans une couleur. Elles se règlent dans la")}{" "}
              <Link href={designUrl} className="text-gold underline underline-offset-2">
                {t("fiche du design PK")}{design}
              </Link>
              .
            </p>
          </div>

          <div className="mt-3.5">
            <FormRow label={t("Description")}>
              <Textarea
                name="description"
                rows={3}
                defaultValue={typedEntry.description ?? ""}
                placeholder={t("Visible dans le catalogue…")}
                className="min-h-[64px]"
              />
            </FormRow>
          </div>
        </div>

        <Card className="mt-8">
          <CardTitle>{t("Supprimer ce code PK")}</CardTitle>
          <p className="mb-4 text-xs text-paper/60">
            {t("Supprime definitivement ce code du catalogue. Sans effet sur les sacs deja fabriques avec ce SKU.")}
          </p>
          <ConfirmSubmitButton
            confirmMessage={t("Supprimer le code PK \"{sku}\" du catalogue ? Cette action est definitive.", { sku: typedEntry.sku })}
            formAction={deleteWithSku}
          >
            {t("Supprimer le code PK")}
          </ConfirmSubmitButton>
        </Card>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-end gap-2.5 border-t border-line bg-bone px-4 py-3.5 md:left-64 md:px-8">
        <Link href="/catalogue" className="rounded-sm border border-line px-4 py-2 text-sm text-paper/70 hover:border-gold">
          {t("Annuler")}
        </Link>
        <button type="submit" className="rounded-sm bg-gold px-4 py-2 text-sm text-ink">
          {t("Enregistrer")}
        </button>
      </div>
    </form>
  );
}
