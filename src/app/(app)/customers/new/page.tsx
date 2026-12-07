import { PageHeader } from "@/components/PageHeader";
import { NewCustomerWizard } from "@/components/NewCustomerWizard";
import { t } from "@/lib/i18n/server";

export default function NewCustomerPage({ searchParams }: { searchParams: { error?: string } }) {
  return (
    <div>
      <PageHeader eyebrow={t("Clients Pro")} title={t("Nouveau client pro")} />

      {searchParams?.error && <p className="mb-4 text-sm text-danger">{t("Erreur :")} {searchParams.error}</p>}

      <NewCustomerWizard />
    </div>
  );
}
