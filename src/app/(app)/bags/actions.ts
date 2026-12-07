"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { PaymentStatus, SkuCatalog, StagePhase, StageStatus } from "@/types/database";
import { PAYMENT_STATUS_LABELS } from "@/lib/constants";
import { fixedStageApplies, isFixedStage, isModelDependentStage, phaseRank } from "@/lib/stages";
import { skuFitsBag, type FitBag, type FitModel } from "@/lib/sku";
import { t } from "@/lib/i18n/server";

function str(formData: FormData, key: string) {
  const v = formData.get(key);
  return v ? String(v) : null;
}

// Annee de fabrication d'origine (LV / Hermes) : champ facultatif, annee a
// 4 chiffres uniquement. Renvoie null si vide, NaN si la saisie est invalide.
function parseFactoryYear(raw: string | null): number | null {
  const value = raw?.trim();
  if (!value) return null;
  const year = Number(value);
  return Number.isInteger(year) && year >= 1800 && year <= 2100 ? year : NaN;
}

export async function createBag(
  formData: FormData
): Promise<{
  id?: string;
  error?: string;
  skuWarning?: string;
  matchingOrders?: { id: string; order_name: string }[];
}> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const modelId = str(formData, "model_id");
  const supplierId = str(formData, "supplier_id");
  const authNumber = str(formData, "auth_number_supplier");
  const receivedDate = str(formData, "received_date");
  const factoryYear = parseFactoryYear(str(formData, "factory_year"));
  // Lien optionnel vers le Drive de la societe (alternative/complement a une
  // photo envoyee directement).
  const photosLink = str(formData, "photos_link")?.trim() || null;
  const invoiceNumber = str(formData, "invoice_number");
  const sizeVerified = formData.get("size_verified") === "on";
  const canvasVerified = formData.get("canvas_verified") === "on";
  // SKU optionnel a la reception : s'il est renseigne, le sac devient
  // directement un produit fini (voir assignSku ci-dessous). Sinon il reste
  // en pieces detachees, en attente, jusqu'a attribution ulterieure.
  const skuInput = str(formData, "sku")?.trim() || null;
  const saleType = skuInput ? "assemble" : "disassemble";

  // Tous les champs du formulaire de creation sont obligatoires, sauf le SKU,
  // la photo, le lien Drive et l'annee de fabrication d'origine (verification
  // cote serveur en complement du bouton grise cote client).
  if (
    !modelId ||
    !supplierId ||
    !authNumber ||
    !receivedDate ||
    !invoiceNumber ||
    !sizeVerified ||
    !canvasVerified
  ) {
    return { error: t("Merci de renseigner tous les champs") };
  }
  if (Number.isNaN(factoryYear)) {
    return { error: t("L'annee de fabrication doit etre une annee a 4 chiffres (ex : 2019).") };
  }

  // Le libelle affiche du sac est derive automatiquement du modele choisi
  // (ex: "Louis Vuitton Speedy 35") — plus besoin de le saisir a la main.
  const { data: model } = await supabase
    .from("bag_models")
    .select("*, brands(name)")
    .eq("id", modelId)
    .single();

  const modelLabel = model
    ? [model.brands?.name, model.name, model.base_size].filter(Boolean).join(" ")
    : "";

  const payload = {
    // sku et serial_number ne sont pas saisis a la creation : le sku reste
    // vide (modifiable plus tard sur la fiche du sac), le serial_number est
    // genere automatiquement cote base de donnees (format PKAAMMNNN).
    model_id: modelId,
    model_label: modelLabel,
    brand_id: model?.brand_id ?? null,
    size_verified: sizeVerified,
    canvas_verified: canvasVerified,
    supplier_id: supplierId,
    auth_number_supplier: authNumber,
    factory_year: factoryYear,
    // delivery_date (date d'expedition prevue) reste vide : elle vient de la
    // commande rattachee, voir orders/actions.ts.
    received_date: receivedDate,
    photos_link: photosLink,
    invoice_number: invoiceNumber,
    sale_type: saleType,
    created_by: user?.id ?? null,
  };

  const { data, error } = await supabase.from("bags").insert(payload).select("id").single();

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/bags");

  // Si un SKU a ete renseigne, on l'attribue tout de suite (meme logique
  // que depuis le stock) : ca pose le sku, configure les etapes de
  // fabrication propres a ce SKU et fait avancer la phase automatiquement.
  let skuWarning: string | undefined;
  if (skuInput) {
    const assignResult = await assignSku(data.id, skuInput);
    if (assignResult.error) skuWarning = t("Sac cree, mais SKU non applique : {error}", { error: assignResult.error });
  }

  // Des commandes en statut "sac a commander" attendent peut-etre justement
  // ce modele : on les signale (rattachement propose, pas automatique).
  const { data: matchingOrders } = await supabase
    .from("orders")
    .select("id, order_name")
    .eq("status", "sac_a_commander")
    .eq("desired_model_id", modelId)
    .is("bag_id", null);

  return { id: data.id, skuWarning, matchingOrders: matchingOrders ?? [] };
}

export async function updateBag(bagId: string, formData: FormData) {
  const supabase = createClient();

  const factoryYear = parseFactoryYear(str(formData, "factory_year"));
  if (Number.isNaN(factoryYear)) {
    redirect(
      `/bags/${bagId}?view=infos&error=${encodeURIComponent(
        t("L'annee de fabrication doit etre une annee a 4 chiffres (ex : 2019).")
      )}`
    );
  }

  const payload = {
    // Le sku n'est plus modifiable ici : voir assignSku() (attribution depuis
    // le catalogue, qui pilote aussi les etapes de fabrication).
    model_label: str(formData, "model_label"),
    size: str(formData, "size"),
    size_verified: formData.get("size_verified") === "on",
    canvas_verified: formData.get("canvas_verified") === "on",
    canvas_notes: str(formData, "canvas_notes"),
    supplier_id: str(formData, "supplier_id") || null,
    auth_number_supplier: str(formData, "auth_number_supplier"),
    purchase_date: str(formData, "purchase_date"),
    received_date: str(formData, "received_date"),
    factory_year: factoryYear,
    photos_link: str(formData, "photos_link"),
    invoice_number: str(formData, "invoice_number"),
    // purchase_price, sale_type et delivery_date ne sont plus saisis depuis ce
    // formulaire (prix d'achat et type de vente juges non pertinents ici ;
    // sale_type est deja pilote automatiquement par assignSku(), et
    // delivery_date reflete desormais la date d'expedition prevue de la
    // commande liee, voir orders/actions.ts) : on ne les touche donc pas ici.
    // current_phase n'est plus modifiable a la main : elle avance seule
    // (trigger advance_bag_phase) quand toutes les etapes d'une phase sont
    // cochees. Voir migration 0008.
    notes: str(formData, "notes"),
  };

  const { error } = await supabase.from("bags").update(payload).eq("id", bagId);

  if (error) {
    redirect(`/bags/${bagId}?error=${encodeURIComponent(error.message)}`);
  }

  revalidatePath(`/bags/${bagId}`);
  revalidatePath("/bags");
  redirect(`/bags/${bagId}?view=infos&saved=${encodeURIComponent(t("Modifications enregistrees"))}`);
}

// Attribution d'un SKU depuis le stock : le SKU determine, via le catalogue
// (table sku_catalog, importee du fichier maitre de l'atelier), quelles
// etapes de la phase FABRICATION s'appliquent a ce sac precis et dans quel
// ordre. Les autres phases sont fixes (reception, desassemblage, controle
// qualite, emballage, expedition, comptabilite : voir isFixedStage). On :
//   - supprime les etapes de fabrication pilotees par le SKU qui ne
//     s'appliquent plus
//   - cree les etapes de fabrication qui s'appliquent et n'existent pas
//     encore (statut initial "a faire") ; complete les etapes fixes manquantes
//   - met a jour l'ordre (sequence_override) / la note de sous-traitance
//     des etapes deja presentes, sans reinitialiser leur avancement
// Trouve le code a attribuer a partir de la saisie :
//   1. un code exact (PKSBLK35) ;
//   2. sinon un design (PKS) ou un debut de code : on garde, parmi ses codes,
//      ceux qui correspondent au modele et a la taille du sac. Un seul = c'est
//      lui qui est attribue ; plusieurs (couleurs) = on demande de preciser.
// Un code d'un autre modele ou d'une autre taille que le sac est refuse.
async function resolveCatalogEntry(
  supabase: ReturnType<typeof createClient>,
  input: string,
  bag: FitBag,
  models: Map<string, FitModel>
): Promise<{ entry?: SkuCatalog; error?: string }> {
  const fits = (c: SkuCatalog) => skuFitsBag(bag, { sku: c.sku, bagModelId: c.bag_model_id }, models, t);

  const exact = await supabase.from("sku_catalog").select("*").ilike("sku", input).maybeSingle();
  if (exact.error) return { error: exact.error.message };
  if (exact.data) {
    const entry = exact.data as SkuCatalog;
    const fit = fits(entry);
    if (!fit.ok) {
      return {
        error: t("Le code {sku} correspond a {entryLabel}, mais ce sac est un {bagLabel}. Choisis un code de la bonne taille.", { sku: entry.sku, entryLabel: fit.entryLabel, bagLabel: fit.bagLabel }),
      };
    }
    return { entry };
  }

  const normalized = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!normalized) return { error: t("SKU \"{input}\" introuvable dans le catalogue.", { input }) };
  const designKey = normalized.startsWith("PK") ? normalized.slice(2) : normalized;

  let candidates: SkuCatalog[] = [];
  if (designKey) {
    const { data, error } = await supabase.from("sku_catalog").select("*").eq("design", designKey).limit(300);
    if (!error) candidates = (data ?? []) as SkuCatalog[];
  }
  if (candidates.length === 0) {
    const { data } = await supabase.from("sku_catalog").select("*").ilike("sku", `${normalized}%`).limit(300);
    candidates = (data ?? []) as SkuCatalog[];
  }
  if (candidates.length === 0) return { error: t("SKU \"{input}\" introuvable dans le catalogue.", { input }) };

  const fitting = candidates.filter((c) => fits(c).ok);
  if (fitting.length === 0) {
    return { error: t("Aucun code « {input} » ne correspond a ce sac ({bagLabel}).", { input, bagLabel: fits(candidates[0]).bagLabel }) };
  }
  if (fitting.length === 1) return { entry: fitting[0] };

  const list = fitting
    .slice(0, 6)
    .map((c) => c.sku)
    .join(", ");
  return {
    error: t("« {input} » correspond a {length} codes pour ce sac : {list}{p4}. Precise le code (couleur).", { input, length: fitting.length, list, p4: fitting.length > 6 ? "…" : "" }),
  };
}

export async function assignSku(
  bagId: string,
  sku: string
): Promise<{ error?: string; sku?: string }> {
  const supabase = createClient();
  const cleanSku = sku.trim();
  if (!cleanSku) return { error: t("SKU vide") };

  const [{ data: bagIdentity }, { data: modelRows }] = await Promise.all([
    supabase.from("bags").select("model_id, model_label, size").eq("id", bagId).maybeSingle(),
    supabase.from("bag_models").select("id, name, base_size"),
  ]);
  const models = new Map<string, FitModel>(
    (modelRows ?? []).map((m) => [
      m.id as string,
      { id: m.id as string, name: m.name as string, baseSize: (m.base_size as string | null) ?? null },
    ])
  );
  const fitBag: FitBag = {
    modelId: (bagIdentity?.model_id as string | null) ?? null,
    modelLabel: (bagIdentity?.model_label as string | null) ?? null,
    size: (bagIdentity?.size as string | null) ?? null,
  };

  const resolved = await resolveCatalogEntry(supabase, cleanSku, fitBag, models);
  if (resolved.error || !resolved.entry) {
    return { error: resolved.error ?? t("SKU \"{cleanSku}\" introuvable dans le catalogue.", { cleanSku }) };
  }
  const catalogEntry = resolved.entry;

  // Plafond de production (capsules / editions limitees, migration 0035) : on
  // refuse un sac de plus quand le nombre de sacs deja attribues a ce code atteint
  // le plafond. Lu a part : sans la migration, la colonne n'existe pas et rien
  // n'est bloque.
  const { data: capRow } = await supabase
    .from("sku_catalog")
    .select("max_units")
    .eq("sku", catalogEntry.sku)
    .maybeSingle();
  const cap = (capRow?.max_units as number | null | undefined) ?? null;
  if (cap) {
    const { count } = await supabase
      .from("bags")
      .select("id", { count: "exact", head: true })
      .eq("sku", catalogEntry.sku)
      .neq("id", bagId);
    if ((count ?? 0) >= cap) {
      return {
        error: t("Plafond atteint : {sku} est limité à {cap} pièce(s) ; {count} sac(s) déjà attribué(s).", { sku: catalogEntry.sku, cap, count: count ?? 0 }),
      };
    }
  }

  const steps = (catalogEntry.steps ?? {}) as Record<string, number | string>;

  // On pose d'abord le SKU sur le sac (avant de toucher aux etapes) : le
  // trigger d'avancement automatique des phases lit bags.sku pour decider si
  // un sac en "stock propre" doit repartir en fabrication, il doit donc voir
  // la valeur a jour au moment ou les lignes de bag_stage_progress bougent.
  const { error: bagError } = await supabase
    .from("bags")
    // Attribuer un SKU fait de ce sac un produit fini : on bascule sale_type
    // sur "assemble" (meme s'il avait ete recu comme "piece detachees").
    .update({ sku: catalogEntry.sku, sku_edition: catalogEntry.edition, sale_type: "assemble" })
    .eq("id", bagId);

  if (bagError) return { error: bagError.message };

  const [{ data: stages }, { data: existingProgress }, { data: bagRow }] = await Promise.all([
    supabase.from("production_stages").select("*").eq("is_active", true),
    supabase.from("bag_stage_progress").select("*").eq("bag_id", bagId),
    supabase
      .from("bags")
      .select("model_label, size, current_phase, bag_models(name, base_size)")
      .eq("id", bagId)
      .maybeSingle(),
  ]);

  // Deux etapes fixes dependent du modele du sac associe au SKU : "Ajout des
  // bandes" (Speedy 35+ et Keepall) et "Broderie cote" (tous sauf Neverfull).
  // Le modele du SKU prime ; a defaut, celui du sac, puis son libelle.
  const bagModel = Array.isArray(bagRow?.bag_models) ? bagRow?.bag_models[0] : bagRow?.bag_models;
  const skuModel = catalogEntry.bag_model_id ? models.get(catalogEntry.bag_model_id as string) : undefined;
  const ruleName: string | null | undefined = skuModel?.name ?? bagModel?.name ?? bagRow?.model_label;
  const ruleSize: string | null | undefined = skuModel?.baseSize ?? bagModel?.base_size ?? bagRow?.size;
  const currentRank = phaseRank((bagRow?.current_phase ?? "reception") as StagePhase);

  const existingByStage = new Map((existingProgress ?? []).map((p) => [p.stage_id, p]));

  const toDelete: string[] = [];
  const toInsert: Record<string, unknown>[] = [];
  const toUpdate: { id: string; sequence_override: number | null; subcontract_note: string | null }[] = [];

  for (const stage of stages ?? []) {
    const existing = existingByStage.get(stage.id);

    // Etape fixe (toutes les phases hors fabrication, + etapes de fabrication
    // sans colonne catalogue) : appliquee a tous les sacs, la recette du SKU
    // n'y change rien. Un sac recu en "pieces detachees, en attente" n'avait
    // ete seede qu'avec reception + desassemblage ; attribuer un SKU en fait
    // desormais un produit fini, il faut donc completer le reste du parcours
    // (controle qualite, emballage, expedition, comptabilite...). On ne recree
    // pas d'etape dans une phase deja passee. Exceptions selon le modele :
    // bandes (Speedy 35+ / Keepall) et broderie cote (pas les Neverfull) ; une
    // etape qui ne s'applique pas est retiree tant qu'elle n'est pas commencee.
    if (isFixedStage(stage)) {
      if (!fixedStageApplies(stage.catalog_column, ruleName, ruleSize)) {
        if (existing && existing.status === "a_faire") toDelete.push(existing.id);
      } else if (!existing) {
        // Une etape qui depend du modele (bandes, broderie cote) est ajoutee
        // meme si le sac a deja depasse sa phase, tant qu'il n'est pas expedie.
        const insertable =
          phaseRank(stage.phase) >= currentRank ||
          (isModelDependentStage(stage.catalog_column) && currentRank < phaseRank("shipping"));
        if (insertable) {
          toInsert.push({ bag_id: bagId, stage_id: stage.id, status: "a_faire" });
        }
      } else if (existing.sequence_override !== null || existing.subcontract_note !== null) {
        // Ordre par defaut : on efface une position heritee d'une ancienne recette.
        toUpdate.push({ id: existing.id, sequence_override: null, subcontract_note: null });
      }
      continue;
    }

    const raw = steps[stage.catalog_column];
    // 0 est traite exactement comme une case vide : l'etape ne s'applique
    // pas a ce SKU (confirme sur le fichier maitre de l'atelier).
    const applicable = raw !== undefined && raw !== null && raw !== "" && raw !== 0 && raw !== "0";

    if (!applicable) {
      if (existing) toDelete.push(existing.id);
      continue;
    }

    const numeric = typeof raw === "number" ? raw : Number(raw);
    const sequence_override = Number.isFinite(numeric) ? numeric : null;
    const subcontract_note = typeof raw === "string" && !Number.isFinite(Number(raw)) ? raw : null;

    if (existing) {
      toUpdate.push({ id: existing.id, sequence_override, subcontract_note });
    } else {
      toInsert.push({
        bag_id: bagId,
        stage_id: stage.id,
        status: "a_faire",
        sequence_override,
        subcontract_note,
      });
    }
  }

  if (toDelete.length > 0) {
    const { error } = await supabase.from("bag_stage_progress").delete().in("id", toDelete);
    if (error) return { error: error.message };
  }

  if (toInsert.length > 0) {
    const { error } = await supabase.from("bag_stage_progress").insert(toInsert);
    if (error) return { error: error.message };
  }

  for (const u of toUpdate) {
    const { error } = await supabase
      .from("bag_stage_progress")
      .update({ sequence_override: u.sequence_override, subcontract_note: u.subcontract_note })
      .eq("id", u.id);
    if (error) return { error: error.message };
  }

  // Filet de securite : si aucune ligne de bag_stage_progress n'a bouge
  // (cas rare), on force quand meme la verification du passage de phase.
  await supabase.rpc("advance_bag_phase", { p_bag_id: bagId });

  revalidatePath(`/bags/${bagId}`);
  revalidatePath("/bags");
  revalidatePath("/production");
  return { sku: catalogEntry.sku };
}

export async function updateStageProgress(
  bagId: string,
  stageId: string,
  status: StageStatus,
  notes: string | null
): Promise<{ error?: string }> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Garde-fou metier : on ne peut pas marquer une etape d'expedition comme
  // terminee si la commande liee au sac n'est pas entierement payee (evite
  // d'expedier un sac dont le reglement est encore en attente/partiel).
  if (status === "termine") {
    const { data: stage } = await supabase
      .from("production_stages")
      .select("phase")
      .eq("id", stageId)
      .maybeSingle();

    if (stage?.phase === "shipping") {
      const { data: order } = await supabase
        .from("orders")
        .select("payment_status, customer_type, customer_id")
        .eq("bag_id", bagId)
        .neq("status", "annule")
        .maybeSingle();

      if (!order) {
        return {
          error: t("Impossible de valider cette etape : aucune commande n'est rattachee a ce sac."),
        };
      }

      // Un particulier n'a pas de conditions de paiement enregistrees : la
      // regle reste stricte (paye a 100% requis). Un client pro peut avoir
      // ete configure en "partiel" (un acompte suffit) ou "consignement"
      // (aucune avance requise avant expedition).
      let requiredStatuses: PaymentStatus[] = ["paye"];
      if (order.customer_type === "professionnel" && order.customer_id) {
        const { data: customer } = await supabase
          .from("customers")
          .select("payment_terms")
          .eq("id", order.customer_id)
          .maybeSingle();

        if (customer?.payment_terms === "consignement") {
          requiredStatuses = [];
        } else if (customer?.payment_terms === "partiel") {
          requiredStatuses = ["partiel", "paye"];
        }
      }

      if (requiredStatuses.length > 0 && !requiredStatuses.includes(order.payment_status)) {
        return {
          error:
            t("Impossible de valider cette etape : le paiement de la commande n'est pas encore suffisant (statut actuel : {status}).", {
              status: t(PAYMENT_STATUS_LABELS[order.payment_status as PaymentStatus]) ?? order.payment_status,
            }),
        };
      }
    }
  }

  // blocked_at memorise depuis quand l'etape est bloquee (utilise par le
  // tableau de bord) : on ne le reinitialise pas si elle l'etait deja.
  let blockedAt: string | null = null;
  if (status === "bloque") {
    const { data: current } = await supabase
      .from("bag_stage_progress")
      .select("status, blocked_at")
      .eq("bag_id", bagId)
      .eq("stage_id", stageId)
      .single();
    blockedAt = current?.status === "bloque" && current.blocked_at ? current.blocked_at : new Date().toISOString();
  }

  const { error } = await supabase
    .from("bag_stage_progress")
    .update({
      status,
      notes,
      completed_at: status === "termine" ? new Date().toISOString() : null,
      blocked_at: blockedAt,
      assigned_to: user?.id ?? null,
    })
    .eq("bag_id", bagId)
    .eq("stage_id", stageId);

  if (error) return { error: error.message };

  await supabase.from("activity_log").insert({
    bag_id: bagId,
    user_id: user?.id ?? null,
    action: `Etape mise a jour: ${status}`,
  });

  revalidatePath(`/bags/${bagId}`);
  revalidatePath("/production");
  return {};
}

export async function deleteBag(bagId: string) {
  const supabase = createClient();
  await supabase.from("bags").delete().eq("id", bagId);
  revalidatePath("/bags");
  redirect("/bags");
}

export async function uploadBagPhoto(bagId: string, formData: FormData) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const file = formData.get("photo") as File | null;
  if (!file || file.size === 0) return;

  const safeName = file.name.replace(/[^a-zA-Z0-9.\-_]/g, "_");
  const path = `${bagId}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from("bag-photos")
    .upload(path, file, { contentType: file.type || "image/jpeg" });

  if (uploadError) {
    throw new Error(uploadError.message);
  }

  await supabase.from("bag_photos").insert({
    bag_id: bagId,
    storage_path: path,
    uploaded_by: user?.id ?? null,
  });

  revalidatePath(`/bags/${bagId}`);
}

export async function deleteBagPhoto(photoId: string, storagePath: string, bagId: string) {
  const supabase = createClient();
  await supabase.storage.from("bag-photos").remove([storagePath]);
  await supabase.from("bag_photos").delete().eq("id", photoId);
  revalidatePath(`/bags/${bagId}`);
}
