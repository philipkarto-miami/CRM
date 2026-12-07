import { PageHeader } from "@/components/PageHeader";
import { Input, Label } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { safeNext } from "@/lib/access";
import { t } from "@/lib/i18n/server";
import { unlock } from "./actions";

// Écran du code d'accès : Catalogue produits, Commandes, Fournisseurs, Clients Pro.
// Le middleware renvoie ici (?next=<page demandée>) tant que le code n'a pas été saisi.
export default function UnlockPage({
  searchParams,
}: {
  searchParams: { next?: string; e?: string; left?: string; s?: string };
}) {
  const next = safeNext(searchParams?.next);
  const left = Math.max(0, Math.floor(Number(searchParams?.left ?? 0)) || 0);
  const minutes = Math.max(1, Math.ceil((Number(searchParams?.s ?? 900) || 900) / 60));

  let error: string | null = null;
  switch (searchParams?.e) {
    case "bad":
      error = left > 0 ? t("Code incorrect. Il reste {n} essai(s).", { n: left }) : t("Code incorrect.");
      break;
    case "locked":
      error = t("Trop d'essais. Réessaie dans {m} min.", { m: minutes });
      break;
    case "migration":
      error = t(
        "La migration 0037_code_acces_sections.sql n'est pas encore appliquée dans Supabase : lance-la dans l'éditeur SQL, puis réessaie."
      );
      break;
    case "error":
      error = t("Impossible de vérifier le code, réessaie dans un instant.");
      break;
  }

  return (
    <div>
      <PageHeader eyebrow={t("Accès protégé")} title={t("Code d'accès")} />
      <form action={unlock} className="card max-w-sm space-y-4 rounded-sm p-6">
        <p className="text-sm text-paper/60">
          {t("Cette section est protégée : catalogue produits, commandes, fournisseurs et clients Pro.")}
        </p>
        <input type="hidden" name="next" value={next} />
        <div>
          <Label>{t("Code")}</Label>
          <Input
            type="password"
            name="pin"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={12}
            autoComplete="off"
            autoFocus
            required
            className="text-center text-lg tracking-[0.5em]"
          />
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <Button type="submit" className="w-full">
          {t("Déverrouiller")}
        </Button>
      </form>
    </div>
  );
}
