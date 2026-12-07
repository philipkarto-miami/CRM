"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { updateOrder, deleteOrder, cancelOrder, linkOrderToBag } from "@/app/(app)/orders/actions";
import { PAYMENT_STATUS_LABELS, PHASE_LABELS } from "@/lib/constants";
import { formatDate } from "@/lib/utils";
import { Badge } from "@/components/ui/Badge";
import type { Order, StagePhase } from "@/types/database";
import { useIntlTag, useT } from "@/lib/i18n/client";

export function OrderRow({
  order,
  bagLabel,
  bagPhase,
  desiredModelLabel,
  matchingBags,
  customerName,
}: {
  order: Order;
  bagLabel: string | null;
  bagPhase: StagePhase | null;
  desiredModelLabel: string | null;
  matchingBags: { id: string; serial_number: string; model_label: string }[];
  customerName: string;
}) {
  const t = useT();
  const intlTag = useIntlTag();
  const [isPending, startTransition] = useTransition();
  const [linkError, setLinkError] = useState<string | null>(null);

  function patch(field: "payment_status", value: string) {
    const fd = new FormData();
    fd.set("status", order.status);
    fd.set("payment_status", field === "payment_status" ? value : order.payment_status);
    fd.set("invoice_number", order.invoice_number ?? "");
    fd.set("shipping_carrier", order.shipping_carrier ?? "");
    fd.set("tracking_number", order.tracking_number ?? "");
    fd.set("shipped_at", order.shipped_at ?? "");
    fd.set("sale_price", order.sale_price?.toString() ?? "");
    fd.set("expected_shipping_date", order.expected_shipping_date ?? "");
    if (order.is_priority) fd.set("is_priority", "on");
    fd.set("notes", order.notes ?? "");
    startTransition(() => {
      updateOrder(order.id, fd);
    });
  }

  function link(bagId: string) {
    setLinkError(null);
    startTransition(async () => {
      const result = await linkOrderToBag(order.id, bagId);
      if (result.error) setLinkError(result.error);
    });
  }

  return (
    <tr id={`order-${order.id}`} className="scroll-mt-4 border-b border-line/60 last:border-0">
      <td className="px-4 py-3 text-paper/80">
        <Link href={`/orders/${order.id}`} className="text-gold hover:underline">
          {order.order_name}
        </Link>
      </td>
      <td className="px-4 py-3 text-paper/60">
        {bagLabel ?? (
          <span>
            <span className="text-paper/40">{t("Souhaite :")} </span>
            {desiredModelLabel ?? "-"}
            {matchingBags.length > 0 && (
              <span className="ml-2 space-x-1">
                {matchingBags.map((b) => (
                  <button
                    key={b.id}
                    disabled={isPending}
                    onClick={() => link(b.id)}
                    className="rounded-sm border border-gold/40 px-2 py-0.5 text-xs text-gold hover:bg-gold/10"
                  >
                    {t("Relier")} {b.serial_number}
                  </button>
                ))}
              </span>
            )}
            {linkError && <p className="mt-1 text-xs text-danger">{linkError}</p>}
          </span>
        )}
      </td>
      <td className="px-4 py-3 text-paper/60">{customerName}</td>
      <td className="px-4 py-3">
        {order.status === "annule" ? (
          <Badge tone="red">{t("Annulee")}</Badge>
        ) : bagPhase ? (
          <Badge tone="gold">{t(PHASE_LABELS[bagPhase])}</Badge>
        ) : (
          <span className="text-xs text-paper/45">{t("En attente de sac")}</span>
        )}
      </td>
      <td className="px-4 py-3">
        <select
          disabled={isPending}
          defaultValue={order.payment_status}
          onChange={(e) => patch("payment_status", e.target.value)}
          className="input-base px-2 py-1 text-xs"
        >
          {Object.entries(PAYMENT_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {t(label)}
            </option>
          ))}
        </select>
      </td>
      <td className="px-4 py-3 text-paper/60">{formatDate(order.order_date, intlTag)}</td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-3">
          {order.status !== "annule" && (
            <button
              onClick={() => {
                if (
                  window.confirm(
                    t("Annuler la commande \"{order_name}\" ? Le sac rattache redeviendra disponible.", { order_name: order.order_name })
                  )
                ) {
                  startTransition(() => cancelOrder(order.id));
                }
              }}
              className="text-xs text-paper/50 hover:underline"
            >
              {t("Annuler")}
            </button>
          )}
          <button
            onClick={() => {
              if (window.confirm(t("Supprimer la commande \"{order_name}\" ? Cette action est definitive.", { order_name: order.order_name }))) {
                startTransition(() => deleteOrder(order.id));
              }
            }}
            className="text-xs text-danger hover:underline"
          >
            {t("Supprimer")}
          </button>
        </div>
      </td>
    </tr>
  );
}
