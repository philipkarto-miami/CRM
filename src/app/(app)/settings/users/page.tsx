import { redirect } from "next/navigation";
import { getCurrentProfile, createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/PageHeader";
import { RoleSelect } from "@/components/RoleSelect";
import { formatDate } from "@/lib/utils";
import type { Profile } from "@/types/database";
import { getIntlTag, t } from "@/lib/i18n/server";

export default async function UsersSettingsPage() {
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin") redirect("/dashboard");

  const supabase = createClient();
  const { data: profiles } = await supabase.from("profiles").select("*").order("created_at");

  return (
    <div>
      <PageHeader eyebrow={t("Parametres")} title={t("Utilisateurs")} />

      <div className="card overflow-hidden rounded-sm">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs uppercase tracking-widest2 text-paper/40">
              <th className="px-4 py-3">{t("Nom")}</th>
              <th className="px-4 py-3">{t("Email")}</th>
              <th className="px-4 py-3">{t("Role")}</th>
              <th className="px-4 py-3">{t("Membre depuis")}</th>
            </tr>
          </thead>
          <tbody>
            {(profiles as Profile[] | null)?.map((p) => (
              <tr key={p.id} className="border-b border-line/60 last:border-0">
                <td className="px-4 py-3 text-paper/80">{p.full_name}</td>
                <td className="px-4 py-3 text-paper/60">{p.email}</td>
                <td className="px-4 py-3">
                  <RoleSelect profileId={p.id} role={p.role} />
                </td>
                <td className="px-4 py-3 text-paper/60">{formatDate(p.created_at, getIntlTag())}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-4 text-xs text-paper/40">
        {t("Pour creer un nouvel utilisateur, invite-le depuis le tableau de bord Supabase (Authentication > Users > Invite). Il apparaitra ici automatiquement avec le role \"Atelier\" par defaut ; change son role si besoin.")}
      </p>
    </div>
  );
}
