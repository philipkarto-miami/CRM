"use server";

import { t } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") || "");
  const password = String(formData.get("password") || "");

  const supabase = createClient();
  let message: string | null = null;
  try {
    // 8 s au plus : un Supabase en pause ne doit pas laisser la page tourner dans le vide.
    const { error } = await Promise.race([
      supabase.auth.signInWithPassword({ email, password }),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("deadline")), 8000)),
    ]);
    if (error) {
      message = /fetch|network|timeout|abort/i.test(error.message)
        ? t("Base de donnees injoignable (le projet Supabase est peut-etre en pause).")
        : error.message;
    }
  } catch {
    message = t("Base de donnees injoignable (le projet Supabase est peut-etre en pause).");
  }

  if (message) {
    redirect(`/login?error=${encodeURIComponent(message)}`);
  }

  redirect("/dashboard");
}
