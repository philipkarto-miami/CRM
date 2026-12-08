"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import { clearUnlock } from "@/app/(app)/unlock/actions";

// Style commun des deux boutons ronds du pied de la barre (Verrouiller, Deconnexion).
export const footerIconButton =
  "flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border border-white/20 text-white/70 transition-colors hover:border-goldBright hover:text-goldBright focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-goldBright";

export function LogoutButton() {
  const t = useT();
  const router = useRouter();
  const supabase = createClient();

  return (
    <button
      type="button"
      title={t("Deconnexion")}
      aria-label={t("Deconnexion")}
      className={footerIconButton}
      onClick={async () => {
        // Referme les sections protegees (jeton revoque) tant que la session existe encore.
        await clearUnlock().catch(() => {});
        await supabase.auth.signOut();
        router.push("/login");
        router.refresh();
      }}
    >
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M6.5 3H4a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h2.5M10 5.5 12.5 8 10 10.5M12.5 8H6.5"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
