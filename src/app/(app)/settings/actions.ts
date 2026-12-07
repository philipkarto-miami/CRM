"use server";

import { createClient, getCurrentProfile } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { availabilityFromValues } from "@/lib/collection";
import { COMMERCIAL_EDITIONS, isExecutionKey } from "@/lib/execution";
import type { StagePhase, UserRole } from "@/types/database";
import { t } from "@/lib/i18n/server";
import { isSkuColorCode } from "@/lib/sku";
import { isMissingFunction, isUuid, type PinResult } from "@/lib/access";
import { setUnlockCookie } from "@/lib/access-server";

function str(formData: FormData, key: string) {
  const v = formData.get(key);
  return v ? String(v) : null;
}

export async function createStage(formData: FormData) {
  const supabase = createClient();
  const phase = str(formData, "phase") as StagePhase;
  const name = str(formData, "name");
  const orderIndex = Number(str(formData, "order_index") || "1");

  await supabase.from("production_stages").insert({
    phase,
    name,
    order_index: orderIndex,
  });

  revalidatePath("/settings/stages");
  redirect(`/settings/stages?saved=${encodeURIComponent(t("Etape creee"))}`);
}

export async function toggleStageActive(stageId: string, isActive: boolean) {
  const supabase = createClient();
  await supabase.from("production_stages").update({ is_active: isActive }).eq("id", stageId);
  revalidatePath("/settings/stages");
}

// Objectif de temps d'une etape (mode atelier). Vide ou 0 = pas d'objectif.
export async function updateStageTarget(stageId: string, minutes: number | null): Promise<{ error?: string }> {
  const supabase = createClient();
  const value = minutes && minutes > 0 ? Math.round(minutes) : null;
  const { error } = await supabase.from("production_stages").update({ target_minutes: value }).eq("id", stageId);
  if (error) {
    return {
      error: /target_minutes/.test(error.message)
        ? t("La migration 0034_chrono_atelier.sql n'est pas encore appliquee dans Supabase.")
        : error.message,
    };
  }
  revalidatePath("/settings/stages");
  return {};
}

export async function deleteStage(stageId: string) {
  const supabase = createClient();
  await supabase.from("production_stages").delete().eq("id", stageId);
  revalidatePath("/settings/stages");
}

export async function updateUserRole(profileId: string, role: UserRole) {
  const supabase = createClient();
  await supabase.from("profiles").update({ role }).eq("id", profileId);
  revalidatePath("/settings/users");
}

// ── Matrice de la collection (Reglages > Collection) ─────────────────────────

const COLLECTION_URL = "/settings/collection";
const MIGRATION_0036_MESSAGE =
  "La migration 0036_matrice_collection.sql n'est pas encore appliquee dans Supabase : lance-la dans l'editeur SQL, puis reessaie.";

// Ajoute (sans id) ou modifie (avec id) un design de la matrice : nom, edition
// commerciale, execution, modeles / tailles vendus. Renommer un design renomme
// aussi les codes qui le portent ; changer d'edition met a jour l'edition
// commerciale de ses codes.
export async function saveCollectionDesign(formData: FormData): Promise<void> {
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin") redirect("/dashboard");
  const supabase = createClient();

  const fail = (message: string): never => redirect(`${COLLECTION_URL}?error=${encodeURIComponent(message)}`);

  const id = str(formData, "id");
  const name = (str(formData, "name") ?? "").trim().slice(0, 80);
  const edition = str(formData, "edition") ?? "";
  const executionRaw = str(formData, "execution") ?? "";
  if (!name) fail(t("Le nom du design est obligatoire."));
  if (!(COMMERCIAL_EDITIONS as readonly string[]).includes(edition)) fail(t("Choisis une edition."));
  const execution = isExecutionKey(executionRaw) ? executionRaw : null;
  const availability = availabilityFromValues(formData.getAll("avail").map(String));
  if (Object.keys(availability).length === 0) fail(t("Coche au moins un modele (ex : Speedy 30)."));

  let oldName: string | null = null;
  if (id) {
    const { data: current, error } = await supabase.from("collection_designs").select("name").eq("id", id).maybeSingle();
    if (error) fail(error.message.includes("collection_designs") ? t(MIGRATION_0036_MESSAGE) : error.message);
    oldName = (current?.name as string | undefined) ?? null;
  }

  if (id) {
    const { error } = await supabase.from("collection_designs").update({ name, edition, execution, availability }).eq("id", id);
    if (error) fail(error.code === "23505" ? t("Le design « {name} » existe deja.", { name }) : error.message);
  } else {
    const { data: last } = await supabase
      .from("collection_designs")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { error } = await supabase
      .from("collection_designs")
      .insert({ name, edition, execution, availability, sort_order: ((last?.sort_order as number | undefined) ?? 0) + 1 });
    if (error) {
      fail(
        error.code === "23505"
          ? t("Le design « {name} » existe deja.", { name })
          : /collection_designs/.test(error.message) && /exist/.test(error.message)
            ? t(MIGRATION_0036_MESSAGE)
            : error.message
      );
    }
  }

  // Les codes suivent : nom (si renomme) et edition commerciale. Erreurs ignorees
  // si la colonne design_name n'existe pas encore (migration 0036 absente).
  if (oldName && oldName !== name) await supabase.from("sku_catalog").update({ design_name: name }).eq("design_name", oldName);
  await supabase.from("sku_catalog").update({ commercial_edition: edition }).eq("design_name", name);

  revalidatePath(COLLECTION_URL);
  revalidatePath("/catalogue");
  redirect(`${COLLECTION_URL}?saved=${encodeURIComponent(id ? t("Design enregistre") : t("Design ajoute"))}`);
}

// Retire un design de la matrice. Les codes gardent leur nom (simple etiquette).
export async function deleteCollectionDesign(formData: FormData): Promise<void> {
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin") redirect("/dashboard");
  const id = str(formData, "id");
  if (id) await createClient().from("collection_designs").delete().eq("id", id);
  revalidatePath(COLLECTION_URL);
  redirect(`${COLLECTION_URL}?saved=${encodeURIComponent(t("Design retire de la matrice"))}`);
}

// ── Code d'accès (Réglages > Code d'accès) ────────────────────────────────────

// Change le code des sections protégées (admin, ancien code requis). Les autres
// appareils sont reverrouillés ; l'admin qui change le code reste déverrouillé.
export async function changeSectionPin(formData: FormData): Promise<void> {
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin") redirect("/dashboard");

  const back = (error: string, extra: Record<string, string | number> = {}): never => {
    const params = new URLSearchParams({ e: error });
    for (const [k, v] of Object.entries(extra)) params.set(k, String(v));
    redirect(`/settings/access?${params.toString()}`);
  };

  const current = String(formData.get("current") ?? "").trim();
  const next = String(formData.get("next") ?? "").trim();
  const confirm = String(formData.get("confirm") ?? "").trim();

  if (!/^[0-9]{4,8}$/.test(next)) back("invalid");
  if (next !== confirm) back("mismatch");
  if (!/^[0-9]{1,12}$/.test(current)) back("bad");

  const supabase = createClient();
  const { data, error } = await supabase.rpc("section_pin_change", { p_current: current, p_new: next });
  if (error) back(isMissingFunction(error.message) ? "migration" : "error");

  const res = (data ?? {}) as PinResult;
  if (res.status === "ok" && isUuid(res.token)) {
    setUnlockCookie(res.token);
    revalidatePath("/settings/access");
    redirect(`/settings/access?saved=${encodeURIComponent(t("Code d'accès modifié"))}`);
  }
  if (res.status === "locked") back("locked", { s: res.retry_seconds ?? 900 });
  if (res.status === "bad") back("bad", { left: res.attempts_left ?? 0 });
  if (res.status === "forbidden") redirect("/dashboard");
  if (res.status === "invalid") back("invalid");
  back("error");
}

// ── Couleurs des anciens codes (Réglages > Couleurs des anciens codes) ───────

// Enregistre la couleur choisie pour des fiches d'anciens codes. Écrit UNIQUEMENT
// la couleur (codes PK et acronymes jamais modifiés : la fonction SQL compare la
// liste des codes avant / après et annule tout si elle diffère).
export async function saveLegacyColors(formData: FormData): Promise<void> {
  const profile = await getCurrentProfile();
  if (profile?.role !== "admin") redirect("/dashboard");

  const url = "/settings/couleurs";
  const fail = (message: string): never => redirect(`${url}?error=${encodeURIComponent(message)}`);

  const items: { design: string; color: string }[] = [];
  for (const [key, value] of Array.from(formData.entries())) {
    if (!key.startsWith("c:")) continue;
    const design = key.slice(2);
    const color = String(value);
    if (design && isSkuColorCode(color)) items.push({ design, color });
  }
  if (items.length === 0) fail(t("Aucune couleur choisie : rien n'a été enregistré."));

  const supabase = createClient();
  const { data, error } = await supabase.rpc("set_legacy_design_colors", { p_items: items });
  if (error) {
    fail(
      /set_legacy_design_colors|schema cache|find the function/i.test(error.message)
        ? t("La migration 0038_couleurs_anciens_codes.sql n'est pas encore appliquée dans Supabase : lance-la dans l'éditeur SQL, puis réessaie.")
        : error.message
    );
  }

  revalidatePath("/catalogue", "layout");
  revalidatePath(url);
  redirect(
    `${url}?saved=${encodeURIComponent(
      t("{n} code(s) mis à jour dans {m} fiche(s). Les codes PK n'ont pas changé.", {
        n: Number(data ?? 0),
        m: items.length,
      })
    )}`
  );
}
