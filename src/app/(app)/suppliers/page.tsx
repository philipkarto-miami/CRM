import { createClient } from "@/lib/supabase/server";
import { createSupplier, deleteSupplier } from "./actions";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardTitle } from "@/components/ui/Card";
import { FormRow, Input, Textarea } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { ConfirmSubmitButton } from "@/components/ConfirmSubmitButton";
import { SavedToast } from "@/components/SavedToast";
import type { Supplier } from "@/types/database";
import { t } from "@/lib/i18n/server";

export default async function SuppliersPage() {
  const supabase = createClient();
  const { data: suppliers } = await supabase.from("suppliers").select("*").order("name");

  return (
    <div>
      <SavedToast />
      <PageHeader eyebrow={t("Achats")} title={t("Fournisseurs")} />

      <div className="grid grid-cols-3 gap-8">
        <div className="col-span-2">
          <div className="card overflow-hidden rounded-sm">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-widest2 text-paper/40">
                  <th className="px-4 py-3">{t("Nom")}</th>
                  <th className="px-4 py-3">{t("Contact")}</th>
                  <th className="px-4 py-3">{t("Email")}</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {(suppliers as Supplier[] | null)?.map((s) => (
                  <tr key={s.id} className="border-b border-line/60 last:border-0">
                    <td className="px-4 py-3 text-paper/80">{s.name}</td>
                    <td className="px-4 py-3 text-paper/60">{s.contact_name ?? "-"}</td>
                    <td className="px-4 py-3 text-paper/60">{s.email ?? "-"}</td>
                    <td className="px-4 py-3 text-right">
                      <form action={deleteSupplier.bind(null, s.id)}>
                        <ConfirmSubmitButton
                          confirmMessage={t("Supprimer le fournisseur \"{name}\" ? Cette action est definitive.", { name: s.name })}
                          variant="ghost"
                          className="!px-0 !py-0 text-xs text-danger hover:underline"
                        >
                          {t("Supprimer")}
                        </ConfirmSubmitButton>
                      </form>
                    </td>
                  </tr>
                ))}
                {(!suppliers || suppliers.length === 0) && (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-paper/40">
                      {t("Aucun fournisseur enregistre.")}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <Card>
          <CardTitle>{t("Nouveau fournisseur")}</CardTitle>
          <form action={createSupplier} className="space-y-3">
            <FormRow label={t("Nom")}>
              <Input name="name" required />
            </FormRow>
            <FormRow label={t("Contact")}>
              <Input name="contact_name" />
            </FormRow>
            <FormRow label={t("Email")}>
              <Input type="email" name="email" />
            </FormRow>
            <FormRow label={t("Telephone")}>
              <Input name="phone" />
            </FormRow>
            <FormRow label={t("Notes")}>
              <Textarea name="notes" rows={2} />
            </FormRow>
            <Button type="submit" className="w-full">
              {t("Ajouter")}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
