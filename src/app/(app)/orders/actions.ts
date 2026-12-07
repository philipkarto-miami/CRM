"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assignSku } from "../bags/actions";
import { PAYMENT_STATUS_LABELS } from "@/lib/constants";
import type { PaymentStatus } from "@/types/database";
import { t } from "@/lib/i18n/server";

function str(formData: FormData, key: string) {
  const v = formData.get(key);
  return v ? String(v) : null;
}

export async function createOrder(formData: FormData) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const bagId = str(formData, "bag_id") || null;
  const desiredSku = str(formData, "desired_sku") || null;

  // Type de client : "professionnel" pointe vers le carnet clients pro
  // (customer_id) ; "particulier" n'a pas de fiche, le nom est saisi
  // librement sur la commande (individual_customer_name).
  const customerType = str(formData, "customer_type") === "particulier" ? "particulier" : "professionnel";
  const customerId = customerType === "professionnel" ? str(formData, "customer_id") || null : null;
  const individualCustomerName =
    customerType === "particulier" ? str(formData, "individual_customer_name") : null;

  if (customerType === "professionnel" && !customerId) {
    redirect(`/orders/new?error=${encodeURIComponent(t("Choisis un client professionnel"))}`);
  }
  if (customerType === "particulier" && !individualCustomerName) {
    redirect(`/orders/new?error=${encodeURIComponent(t("Indique le nom ou la reference du client particulier"))}`);
  }

  // Une commande a soit un sac deja en stock, soit (si aucun sac disponible)
  // un modele PK (SKU) souhaite : elle part alors dans la colonne "sac a
  // commander" en attendant qu'un sac correspondant arrive. Le modele
  // fournisseur souhaite est derive du SKU (un SKU = un seul modele).
  if (!bagId && !desiredSku) {
    redirect(`/orders/new?error=${encodeURIComponent(t("Choisis un sac en stock ou un modele PK souhaite"))}`);
  }

  let desiredModelId: string | null = null;
  if (!bagId && desiredSku) {
    const { data: skuEntry } = await supabase
      .from("sku_catalog")
      .select("bag_model_id")
      .eq("sku", desiredSku)
      .maybeSingle();
    desiredModelId = skuEntry?.bag_model_id ?? null;

    // F3 : sans modele fournisseur renseigne sur ce SKU, desired_model_id
    // resterait nul et la commande ne pourrait jamais etre proposee a un
    // sac en stock ni apparaitre correctement dans la vue "A sourcer".
    if (!desiredModelId) {
      redirect(
        `/orders/new?error=${encodeURIComponent(
          t("Ce modele PK n'a pas de modele fournisseur renseigne — complete-le dans le catalogue avant de l'utiliser dans une commande.")
        )}`
      );
    }
  }

  // Un sac deja en stock a ete choisi pour ce modele PK : il faut lui
  // attribuer le SKU tout de suite (comme le fait linkOrderToBag pour une
  // commande rattachee plus tard), sinon le sac reste "sans SKU" et ne
  // repart jamais en fabrication meme si la commande est bien "recue".
  if (bagId && desiredSku) {
    const { data: bag } = await supabase.from("bags").select("sku").eq("id", bagId).maybeSingle();
    if (bag?.sku && bag.sku !== desiredSku) {
      redirect(
        `/orders/new?error=${encodeURIComponent(
          t("Ce sac porte deja le SKU {sku}, different du SKU souhaite ({desiredSku}).", { sku: bag.sku, desiredSku })
        )}`
      );
    }
    if (!bag?.sku) {
      const assignResult = await assignSku(bagId, desiredSku);
      if (assignResult.error) {
        redirect(`/orders/new?error=${encodeURIComponent(assignResult.error)}`);
      }
    }
  }

  const expectedShippingDate = str(formData, "expected_shipping_date");
  const isPriority = formData.get("is_priority") === "on";

  const payload = {
    order_name: str(formData, "order_name"),
    bag_id: bagId,
    desired_model_id: bagId ? null : desiredModelId,
    desired_sku: bagId ? null : desiredSku,
    customer_type: customerType,
    customer_id: customerId,
    individual_customer_name: individualCustomerName,
    sale_type: str(formData, "sale_type") || "assemble",
    sale_price: str(formData, "sale_price") ? Number(str(formData, "sale_price")) : null,
    order_date: str(formData, "order_date"),
    expected_shipping_date: expectedShippingDate,
    is_priority: isPriority,
    status: bagId ? "recu" : "sac_a_commander",
    notes: str(formData, "notes"),
    created_by: user?.id ?? null,
  };

  const { data: created, error } = await supabase.from("orders").insert(payload).select("id").single();

  if (error) {
    redirect(`/orders/new?error=${encodeURIComponent(error.message)}`);
  }

  // La date d'expedition prevue (et la priorite) pilotent deja l'ordre du
  // kanban de production via bags.delivery_date / bags.is_priority : on les
  // recopie tout de suite si un sac est deja rattache.
  if (bagId) {
    await supabase
      .from("bags")
      .update({ delivery_date: expectedShippingDate, is_priority: isPriority })
      .eq("id", bagId);
  }

  await supabase.from("activity_log").insert({
    order_id: created.id,
    bag_id: bagId,
    user_id: user?.id ?? null,
    action: "Commande creee",
  });

  revalidatePath("/orders");
  redirect(`/orders?saved=${encodeURIComponent(t("Commande creee"))}`);
}

// Rattache un sac disponible en stock a une commande qui attendait en "sac
// a commander" (suggere automatiquement, confirme manuellement par l'atelier).
export async function linkOrderToBag(orderId: string, bagId: string): Promise<{ error?: string }> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // F4 : garde-fou anti double-lien. Un sac ne doit etre engage que sur une
  // seule commande active a la fois (les commandes annulees ne comptent
  // pas : leur sac redevient disponible).
  const { data: alreadyLinked } = await supabase
    .from("orders")
    .select("id")
    .eq("bag_id", bagId)
    .neq("status", "annule")
    .maybeSingle();
  if (alreadyLinked && alreadyLinked.id !== orderId) {
    return { error: t("Ce sac vient d'etre rattache a une autre commande.") };
  }

  const [{ data: order }, { data: bag }] = await Promise.all([
    supabase
      .from("orders")
      .select("desired_sku, bag_id, expected_shipping_date, is_priority")
      .eq("id", orderId)
      .maybeSingle(),
    supabase.from("bags").select("sku, serial_number").eq("id", bagId).maybeSingle(),
  ]);

  if (!order) return { error: t("Commande introuvable.") };
  if (order.bag_id) return { error: t("Cette commande a deja un sac rattache.") };

  // F1 : si la commande visait un SKU precis (modele PK), l'attribuer au
  // sac (memes etapes de fabrication que via la fiche sac) plutot que de se
  // contenter de le relier tel quel.
  if (order.desired_sku && bag?.sku !== order.desired_sku) {
    if (bag?.sku) {
      return {
        error: t("Ce sac porte deja le SKU {sku}, different du SKU souhaite par la commande ({desired_sku}).", { sku: bag.sku, desired_sku: order.desired_sku }),
      };
    }
    const assignResult = await assignSku(bagId, order.desired_sku);
    if (assignResult.error) return assignResult;
  }

  // Mise a jour conditionnelle (bag_id encore nul) pour eviter qu'un
  // deuxieme clic concurrent ne rattache la meme commande deux fois.
  const { data: updated, error } = await supabase
    .from("orders")
    .update({ bag_id: bagId, status: "recu" })
    .eq("id", orderId)
    .is("bag_id", null)
    .select("id")
    .maybeSingle();

  if (error) return { error: error.message };
  if (!updated) return { error: t("Cette commande a deja ete rattachee entre-temps.") };

  // Meme logique qu'a la creation : la date d'expedition prevue (et la
  // priorite) de la commande deviennent celles suivies sur le sac desormais
  // rattache.
  await supabase
    .from("bags")
    .update({ delivery_date: order.expected_shipping_date ?? null, is_priority: order.is_priority ?? false })
    .eq("id", bagId);

  await supabase.from("activity_log").insert({
    order_id: orderId,
    bag_id: bagId,
    user_id: user?.id ?? null,
    action: `Sac rattache : ${bag?.serial_number ?? bagId}`,
  });

  revalidatePath("/orders");
  revalidatePath("/orders/sourcing");
  revalidatePath("/bags");
  revalidatePath(`/bags/${bagId}`);
  return {};
}

export async function updateOrder(orderId: string, formData: FormData) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const expectedShippingDate = str(formData, "expected_shipping_date");
  const isPriority = formData.get("is_priority") === "on";
  const newPaymentStatus = str(formData, "payment_status");

  const { data: before } = await supabase.from("orders").select("payment_status").eq("id", orderId).maybeSingle();

  const payload = {
    status: str(formData, "status"),
    payment_status: str(formData, "payment_status"),
    invoice_number: str(formData, "invoice_number"),
    shipping_carrier: str(formData, "shipping_carrier"),
    tracking_number: str(formData, "tracking_number"),
    shipped_at: str(formData, "shipped_at"),
    sale_price: str(formData, "sale_price") ? Number(str(formData, "sale_price")) : null,
    expected_shipping_date: expectedShippingDate,
    is_priority: isPriority,
    notes: str(formData, "notes"),
  };

  const { data: updated } = await supabase
    .from("orders")
    .update(payload)
    .eq("id", orderId)
    .select("bag_id")
    .maybeSingle();

  // Garde bags.delivery_date/is_priority synchronises si la commande change
  // apres coup (ex: reprogrammation d'une commande deja rattachee).
  if (updated?.bag_id) {
    await supabase
      .from("bags")
      .update({ delivery_date: expectedShippingDate, is_priority: isPriority })
      .eq("id", updated.bag_id);
  }

  // On ne journalise que les changements reels de statut de paiement (evite
  // de polluer l'historique a chaque re-soumission avec la meme valeur).
  if (before && newPaymentStatus && before.payment_status !== newPaymentStatus) {
    await supabase.from("activity_log").insert({
      order_id: orderId,
      user_id: user?.id ?? null,
      action: `Paiement : ${PAYMENT_STATUS_LABELS[before.payment_status as PaymentStatus] ?? before.payment_status} -> ${
        PAYMENT_STATUS_LABELS[newPaymentStatus as PaymentStatus] ?? newPaymentStatus
      }`,
    });
  }

  revalidatePath("/orders");
}

// Annule une commande sans la supprimer (garde une trace) : libere son sac
// pour une autre commande, contrairement a un simple statut "en cours".
export async function cancelOrder(orderId: string) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await supabase.from("orders").update({ status: "annule" }).eq("id", orderId);
  await supabase.from("activity_log").insert({
    order_id: orderId,
    user_id: user?.id ?? null,
    action: "Commande annulee",
  });
  revalidatePath("/orders");
  revalidatePath("/orders/sourcing");
  revalidatePath("/bags");
}

export async function deleteOrder(orderId: string) {
  const supabase = createClient();
  await supabase.from("orders").delete().eq("id", orderId);
  revalidatePath("/orders");
}
