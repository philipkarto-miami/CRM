import { signIn } from "./actions";
import { Input, Label } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { t } from "@/lib/i18n/server";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

// Les erreurs Supabase (auth.signInWithPassword) arrivent en anglais ; on les
// traduit quand on les reconnait, sinon on affiche le message tel quel (cas
// des messages deja en francais generes par notre propre middleware).
function friendlyError(message: string) {
  if (/invalid login credentials/i.test(message)) {
    return t("Identifiants invalides. Verifie ton email et ton mot de passe.");
  }
  return t(message);
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: { error?: string };
}) {
  return (
    <div className="relative flex min-h-screen items-center justify-center bg-ink px-4">
      <div className="absolute right-4 top-4">
        <LanguageSwitcher />
      </div>
      <div className="w-full max-w-sm">
        <div className="mb-10 text-center">
          <p className="font-serif text-3xl text-paper">{t("Philip Karto")}</p>
          <p className="eyebrow mt-2">{t("Atelier CRM")}</p>
        </div>

        <form action={signIn} className="card space-y-4 rounded-sm p-6">
          <div>
            <Label>{t("Email")}</Label>
            <Input type="email" name="email" required placeholder={t("prenom@philipkarto.com")} />
          </div>
          <div>
            <Label>{t("Mot de passe")}</Label>
            <Input type="password" name="password" required />
          </div>

          {searchParams?.error && (
            <p className="text-sm text-red-400">{friendlyError(searchParams.error)}</p>
          )}

          <Button type="submit" className="w-full">
            {t("Se connecter")}
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-paper/40">
          {t("Acces reserve aux membres de l'atelier. Pour obtenir un compte, contacte l'administrateur.")}
        </p>
      </div>
    </div>
  );
}
