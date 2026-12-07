import { createClient } from "@/lib/supabase/server";
import { createOrder } from "../actions";
import { PageHeader } from "@/components/PageHeader";
import { FormRow, Input, Textarea } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { PkModelBagPicker } from "@/components/PkModelBagPicker";
import { CustomerTypePicker } from "@/components/CustomerTypePicker";
import type { BagModel, Customer, SkuCatalog } from "@/types/database";
import { t } from "@/lib/i18n/server";

export default async function NewOrderPage({ searchParams }: { searchParams: { error?: string } }) {
  const supabase = createClient();
  const [{ data: allBags }, { data: linkedBagIds }, { data: customers }, { data: skuEntries }, { data: models }] =
    await Promise.all([
      supabase.from("bags").select("id, serial_number, model_id, sku").order("serial_number"),
      // F2 : une commande annulee ne doit pas rendre son sac indisponible.
      supabase.from("orders").select("bag_id").not("bag_id", "is", null).neq("status", "annule"),
      supabase.from("customers").select("id, full_name").order("full_name"),
      supabase.from("sku_catalog").select("sku, edition, bag_model_id").order("sku"),
      supabase.from("bag_models").select("*, brands(name)"),
    ]);

  // Un sac deja rattache a une autre commande n'est plus "disponible" a la
  // vente : le SKU garantissant un modele unique, on filtre juste par
  // modele fournisseur une fois le modele PK choisi (voir PkModelBagPicker).
  const usedBagIds = new Set((linkedBagIds ?? []).map((o) => o.bag_id));
  const availableBags = (allBags ?? []).filter((b) => !usedBagIds.has(b.id));

  const modelLabelById = new Map(
    ((models as (BagModel & { brands: { name: string } | null })[] | null) ?? []).map((m) => [
      m.id,
      [m.brands?.name, m.name, m.base_size].filter(Boolean).join(" "),
    ])
  );

  const pkModelOptions = ((skuEntries as Pick<SkuCatalog, "sku" | "edition" | "bag_model_id">[] | null) ?? []).map(
    (s) => ({
      sku: s.sku,
      bagModelId: s.bag_model_id,
      label: `${s.sku} — ${s.edition ?? "?"} (${s.bag_model_id ? modelLabelById.get(s.bag_model_id) ?? t("modele inconnu") : t("modele non renseigne")})`,
    })
  );

  return (
    <div className="max-w-2xl">
      <PageHeader eyebrow={t("Commandes")} title={t("Nouvelle commande")} />

      {searchParams?.error && (
        <p className="mb-4 text-sm text-red-400">{t("Erreur :")} {searchParams.error}</p>
      )}

      <form action={createOrder} className="card space-y-4 rounded-sm p-6">
        <FormRow label={t("Nom de la commande")}>
          <Input name="order_name" required placeholder={t("CMD-2607-01")} />
        </FormRow>

        <CustomerTypePicker customers={(customers as Pick<Customer, "id" | "full_name">[] | null) ?? []} />

        <PkModelBagPicker pkModels={pkModelOptions} bags={availableBags} />
        <p className="text-xs text-paper/40">
          {t("Un modele PK (SKU) correspond toujours a un seul modele de sac fournisseur : en le choisissant, l'outil ne propose que les sacs en stock compatibles (produits finis avec ce SKU, ou encore en pieces detachees de ce modele). Si aucun ne convient, la commande part en « Sac à commander ».")}
        </p>

        <div className="grid grid-cols-2 gap-4">
          <FormRow label={t("Date de commande")}>
            <Input type="date" name="order_date" defaultValue={new Date().toISOString().slice(0, 10)} />
          </FormRow>
          <FormRow label={t("Date d'expedition prevue")}>
            <Input type="date" name="expected_shipping_date" />
          </FormRow>
        </div>
        <p className="text-xs text-paper/40">
          {t("Cette date pilote le suivi des retards de fabrication : une fois le sac rattache, elle s'affiche sur sa fiche et declenche l'alerte de retard si elle est depassee avant l'expedition. Par defaut, l'ordre de fabrication suit cette date (la plus proche ou la plus depassee en premier).")}
        </p>

        <label className="flex items-center gap-2 text-sm text-paper/70">
          <input type="checkbox" name="is_priority" className="accent-gold" />
          {t("Commande prioritaire (passe devant les autres sacs dans la file de fabrication)")}
        </label>

        <FormRow label={t("Notes")}>
          <Textarea name="notes" rows={3} />
        </FormRow>

        <Button type="submit">{t("Creer la commande")}</Button>
      </form>
    </div>
  );
}
