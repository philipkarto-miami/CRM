"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { UNLOCK_COOKIE, isMissingFunction, isUuid, safeNext, type PinResult } from "@/lib/access";
import { setUnlockCookie } from "@/lib/access-server";

// Saisie du code. Le code est vérifié en base (haché, 5 essais puis 15 min de
// blocage) ; les erreurs reviennent sur /unlock avec un simple code d'erreur,
// le texte est traduit à l'affichage.
export async function unlock(formData: FormData): Promise<void> {
  const next = safeNext(String(formData.get("next") ?? ""));
  const pin = String(formData.get("pin") ?? "").trim();

  function back(error: string, extra: Record<string, string | number> = {}): never {
    const params = new URLSearchParams({ next, e: error });
    for (const [k, v] of Object.entries(extra)) params.set(k, String(v));
    redirect(`/unlock?${params.toString()}`);
  }

  if (!/^[0-9]{1,12}$/.test(pin)) back("bad");

  const supabase = createClient();
  const { data, error } = await supabase.rpc("section_pin_unlock", { p_pin: pin });
  if (error) back(isMissingFunction(error.message) ? "migration" : "error");

  const res = (data ?? {}) as PinResult;
  if (res.status === "ok" && isUuid(res.token)) {
    setUnlockCookie(res.token);
    redirect(next);
  }
  if (res.status === "locked") back("locked", { s: res.retry_seconds ?? 900 });
  if (res.status === "bad") back("bad", { left: res.attempts_left ?? 0 });
  back("error");
}

// Referme les sections (bouton « Verrouiller » de la sidebar).
export async function clearUnlock(): Promise<void> {
  const store = cookies();
  const token = store.get(UNLOCK_COOKIE)?.value;
  if (isUuid(token)) {
    try {
      await createClient().rpc("section_unlock_revoke", { p_token: token });
    } catch {
      // Le cookie est supprimé de toute façon ; le jeton expirera côté base.
    }
  }
  store.delete(UNLOCK_COOKIE);
}

export async function lockSections(): Promise<void> {
  await clearUnlock();
  redirect("/dashboard");
}
