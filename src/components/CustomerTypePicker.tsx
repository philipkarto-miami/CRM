"use client";

import { useState } from "react";
import { FormRow, Input, Select } from "@/components/ui/Field";
import type { Customer, CustomerType } from "@/types/database";
import { useT } from "@/lib/i18n/client";

// Selectionne d'abord le type de client (particulier / professionnel) car
// cela determine completement le champ suivant : un particulier n'a pas de
// fiche dans le carnet clients pro, seul son nom/reference est saisi ici.
export function CustomerTypePicker({
  customers,
}: {
  customers: Pick<Customer, "id" | "full_name">[];
}) {
  const t = useT();
  const [type, setType] = useState<CustomerType>("professionnel");

  return (
    <>
      <FormRow label={t("Type de client")}>
        <Select name="customer_type" value={type} onChange={(e) => setType(e.target.value as CustomerType)}>
          <option value="professionnel">{t("Professionnel")}</option>
          <option value="particulier">{t("Particulier")}</option>
        </Select>
      </FormRow>

      {type === "professionnel" ? (
        <FormRow label={t("Client pro")}>
          <Select name="customer_id" required>
            <option value="">—</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </Select>
        </FormRow>
      ) : (
        <FormRow label={t("Nom / reference du client")}>
          <Input name="individual_customer_name" required placeholder={t("Nom du client particulier")} />
        </FormRow>
      )}
    </>
  );
}
