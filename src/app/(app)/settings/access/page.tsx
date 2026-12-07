import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/supabase/server";
import { PageHeader } from "@/components/PageHeader";
import { SavedToast } from "@/components/SavedToast";
import { Input, Label } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { t } from "@/lib/i18n/server";
import { changeSectionPin } from "../actions";

// Réglages > Code d'accès : le code qui protège Catalogue produits, Commandes,
// Fournisseurs et Clients Pro (migration 0037). Le code n'est jamais affiché :
// il est stocké haché, on peut seulement le remplacer.
export default async function AccessSettingsPage({
  searchParams,
}: {
  searchParams: { e?: string; left?: string; s?: string };
}) {
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin") redirect("/dashboard");

  const left = Math.max(0, Math.floor(Number(searchParams?.left ?? 0)) || 0);
  const minutes = Math.max(1, Math.ceil((Number(searchParams?.s ?? 900) || 900) / 60));

  let error: string | null = null;
  switch (searchParams?.e) {
    case "bad":
      error =
        left > 0
          ? t("Code actuel incorrect. Il reste {n} essai(s).", { n: left })
          : t("Code actuel incorrect.");
      break;
    case "locked":
      error = t("Trop d'essais. Réessaie dans {m} min.", { m: minutes });
      break;
    case "invalid":
      error = t("Le nouveau code doit contenir de 4 à 8 chiffres.");
      break;
    case "mismatch":
      error = t("Les deux nouveaux codes ne sont pas identiques.");
      break;
    case "migration":
      error = t(
        "La migration 0037_code_acces_sections.sql n'est pas encore appliquée dans Supabase : lance-la dans l'éditeur SQL, puis réessaie."
      );
      break;
    case "error":
      error = t("Impossible de modifier le code, réessaie dans un instant.");
      break;
  }

  const digits = { type: "password", inputMode: "numeric" as const, pattern: "[0-9]*", maxLength: 8, autoComplete: "off", required: true };

  return (
    <div>
      <SavedToast />
      <PageHeader eyebrow={t("Parametres")} title={t("Code d'accès")} />
      <p className="-mt-4 mb-6 max-w-2xl text-sm text-paper/55">
        {t("Ce code protège le catalogue produits, les commandes, les fournisseurs et les clients Pro, pour tout le monde, administrateurs compris. Le déverrouillage dure jusqu'à la fermeture du navigateur. Changer le code reverrouille les autres appareils.")}
      </p>

      <form action={changeSectionPin} className="card max-w-sm space-y-4 rounded-sm p-6">
        <div>
          <Label>{t("Code actuel")}</Label>
          <Input {...digits} name="current" />
        </div>
        <div>
          <Label>{t("Nouveau code (4 à 8 chiffres)")}</Label>
          <Input {...digits} name="next" minLength={4} />
        </div>
        <div>
          <Label>{t("Confirmer le nouveau code")}</Label>
          <Input {...digits} name="confirm" minLength={4} />
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button type="submit" className="w-full">
          {t("Changer le code")}
        </Button>
      </form>
    </div>
  );
}
