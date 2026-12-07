import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { deleteCustomer } from "./actions";
import { PageHeader } from "@/components/PageHeader";
import { LinkButton } from "@/components/ui/Button";
import { ConfirmSubmitButton } from "@/components/ConfirmSubmitButton";
import { SavedToast } from "@/components/SavedToast";
import { PAYMENT_TERMS_LABELS } from "@/lib/constants";
import type { Customer } from "@/types/database";
import { t } from "@/lib/i18n/server";

export default async function CustomersPage({ searchParams }: { searchParams: { error?: string } }) {
  const supabase = createClient();
  const { data: customers } = await supabase.from("customers").select("*").order("full_name");

  return (
    <div>
      <SavedToast />
      <PageHeader
        eyebrow={t("Clients Pro")}
        title={t("Carnet clients professionnels")}
        action={<LinkButton href="/customers/new">{t("+ Nouveau client pro")}</LinkButton>}
      />

      {searchParams?.error && <p className="mb-4 text-sm text-danger">{t("Erreur :")} {searchParams.error}</p>}

      <div className="card overflow-hidden rounded-sm">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs uppercase tracking-widest2 text-paper/40">
              <th className="px-4 py-3">{t("Nom")}</th>
              <th className="px-4 py-3">{t("Contact")}</th>
              <th className="px-4 py-3">{t("Email")}</th>
              <th className="px-4 py-3">{t("Telephone")}</th>
              <th className="px-4 py-3">{t("Conditions de paiement")}</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {(customers as Customer[] | null)?.map((c) => (
              <tr key={c.id} className="border-b border-line/60 last:border-0">
                <td className="px-4 py-3">
                  <Link href={`/customers/${c.id}`} className="text-paper/80 hover:text-gold hover:underline">
                    {c.full_name}
                  </Link>
                </td>
                <td className="px-4 py-3 text-paper/60">{c.contact_name ?? "-"}</td>
                <td className="px-4 py-3 text-paper/60">{c.email ?? "-"}</td>
                <td className="px-4 py-3 text-paper/60">{c.phone ?? "-"}</td>
                <td className="px-4 py-3 text-paper/60">
                  {t(PAYMENT_TERMS_LABELS[c.payment_terms])}
                  {c.payment_terms === "partiel" && c.payment_terms_percent
                    ? ` (${c.payment_terms_percent}%)`
                    : ""}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-4">
                    <Link href={`/customers/${c.id}`} className="text-xs text-gold hover:underline">
                      {t("Modifier")}
                    </Link>
                    <Link
                      href={`/customers/${c.id}?tab=historique`}
                      className="text-xs text-paper/60 hover:text-gold hover:underline"
                    >
                      {t("Historique")}
                    </Link>
                    <form action={deleteCustomer.bind(null, c.id)}>
                      <ConfirmSubmitButton
                        confirmMessage={t("Supprimer le client \"{full_name}\" ? Cette action est definitive.", { full_name: c.full_name })}
                        variant="ghost"
                        className="!px-0 !py-0 text-xs text-danger hover:underline"
                      >
                        {t("Supprimer")}
                      </ConfirmSubmitButton>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
            {(!customers || customers.length === 0) && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-paper/40">
                  {t("Aucun client enregistre.")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
