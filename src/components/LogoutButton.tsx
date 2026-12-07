"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { clearUnlock } from "@/app/(app)/unlock/actions";

export function LogoutButton() {
  const t = useT();
  const router = useRouter();
  const supabase = createClient();

  return (
    <button
      onClick={async () => {
        // Referme les sections protegees (jeton revoque) tant que la session existe encore.
        await clearUnlock().catch(() => {});
        await supabase.auth.signOut();
        router.push("/login");
        router.refresh();
      }}
      className="text-xs uppercase tracking-widest2 text-white/50 hover:text-goldBright"
    >
      {t("Deconnexion")}
    </button>
  );
}
