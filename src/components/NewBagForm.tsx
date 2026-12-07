"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createBag, uploadBagPhoto } from "@/app/(app)/bags/actions";
import { linkOrderToBag } from "@/app/(app)/orders/actions";
import { FormRow, Input, Select } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import { PhotoPickerInline } from "@/components/PhotoPickerInline";
import type { BagModel, Supplier } from "@/types/database";
import { useT } from "@/lib/i18n/client";

type ModelWithBrand = BagModel & { brands: { name: string } | null };

// Le numero exact (increment sur 3 chiffres) n'est connu qu'a l'enregistrement
// (attribue cote base de donnees pour eviter tout doublon entre plusieurs
// utilisateurs qui creeraient un sac au meme moment) ; on affiche donc un
// apercu du prefixe AAMM en attendant, dans un champ grise non modifiable.
function serialPreviewPrefix() {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${yy}${mm}`;
}

export function NewBagForm({
  models,
  suppliers,
  skuOptions,
}: {
  models: ModelWithBrand[];
  suppliers: Supplier[];
  skuOptions: { sku: string; edition: string | null }[];
}) {
  const t = useT();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);

  const [modelId, setModelId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [authNumber, setAuthNumber] = useState("");
  const [receivedDate, setReceivedDate] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [sizeOk, setSizeOk] = useState(false);
  const [canvasOk, setCanvasOk] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [skuInput, setSkuInput] = useState("");
  const [pendingBagId, setPendingBagId] = useState<string | null>(null);
  const [matchingOrders, setMatchingOrders] = useState<{ id: string; order_name: string }[]>([]);
  const [skuWarning, setSkuWarning] = useState<string | null>(null);

  const canSubmit =
    modelId !== "" &&
    supplierId !== "" &&
    authNumber.trim() !== "" &&
    receivedDate !== "" &&
    invoiceNumber.trim() !== "" &&
    sizeOk &&
    canvasOk;

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSubmit || isPending) return;

    const fd = new FormData(e.currentTarget);
    setFormError(null);

    startTransition(async () => {
      const result = await createBag(fd);

      if (result.error || !result.id) {
        setFormError(result.error ?? t("Une erreur est survenue."));
        return;
      }

      if (photoFile) {
        const photoFd = new FormData();
        photoFd.set("photo", photoFile);
        await uploadBagPhoto(result.id, photoFd);
      }

      const hasMatches = result.matchingOrders && result.matchingOrders.length > 0;
      if (hasMatches || result.skuWarning) {
        // Des commandes attendaient justement ce modele, et/ou le SKU
        // saisi n'a pas pu etre applique : on informe avant de continuer,
        // plutot que de l'imposer silencieusement.
        setPendingBagId(result.id);
        setMatchingOrders(result.matchingOrders ?? []);
        setSkuWarning(result.skuWarning ?? null);
        return;
      }

      router.push(`/bags/${result.id}?saved=${encodeURIComponent(t("Sac cree"))}`);
    });
  }

  function handleLink(orderId: string) {
    if (!pendingBagId) return;
    startTransition(async () => {
      await linkOrderToBag(orderId, pendingBagId);
      router.push(`/bags/${pendingBagId}`);
    });
  }

  if (pendingBagId) {
    return (
      <div className="card space-y-4 rounded-sm p-6">
        <p className="text-sm text-paper/80">{t("Le sac a été créé.")}</p>
        {skuWarning && <p className="text-sm text-red-400">{t("SKU :")} {skuWarning}</p>}
        {matchingOrders.length > 0 && (
          <p className="text-sm text-paper/80">
            {t("Une ou plusieurs commandes en attente correspondent à ce modèle (« Sac à commander ») — veux-tu relier ce sac à l'une d'elles ?")}
          </p>
        )}
        <div className="space-y-2">
          {matchingOrders.map((o) => (
            <div key={o.id} className="flex items-center justify-between rounded-sm border border-line/60 px-3 py-2">
              <span className="text-sm text-paper/70">{o.order_name}</span>
              <Button type="button" disabled={isPending} onClick={() => handleLink(o.id)}>
                {t("Relier cette commande")}
              </Button>
            </div>
          ))}
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={isPending}
          onClick={() => router.push(`/bags/${pendingBagId}`)}
        >
          {t("Ignorer et voir la fiche du sac")}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="card space-y-6 rounded-sm p-6">
      <p className="text-xs text-paper/40">
        {t("Tous les champs ci-dessous sont obligatoires (sauf le SKU PK, l'année de fabrication, la photo et le lien Drive). Le n° de série PK est généré automatiquement. Le SKU PK et les autres informations (notes...) pourront être complétés plus tard depuis la fiche du sac.")}
      </p>

      {formError && <p className="text-sm text-red-400">{t("Erreur :")} {formError}</p>}

      <FormRow label={t("N° de série (auto-généré à la création)")}>
        <Input value={`PK${serialPreviewPrefix()}···`} disabled />
      </FormRow>

      <FormRow label={t("Modèle")}>
        <Select name="model_id" required value={modelId} onChange={(e) => setModelId(e.target.value)}>
          <option value="">—</option>
          {models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.brands?.name} {m.name} {m.base_size}
            </option>
          ))}
        </Select>
      </FormRow>

      <FormRow label={t("SKU PK a attribuer (optionnel)")}>
        <Input
          name="sku"
          list="new-bag-sku-options"
          value={skuInput}
          onChange={(e) => setSkuInput(e.target.value)}
          placeholder={t("PKPOP35 — laisser vide si pas encore connu")}
        />
        <datalist id="new-bag-sku-options">
          {skuOptions.map((o) => (
            <option key={o.sku} value={o.sku} label={o.edition ?? undefined} />
          ))}
        </datalist>
        <p className="mt-1 text-xs text-paper/40">
          {t("Si renseigne, le sac devient directement un produit fini avec ses etapes de fabrication. Sinon il reste en pieces detachees, en attente, et le SKU PK pourra etre attribue plus tard depuis sa fiche.")}
        </p>
      </FormRow>

      <div className="grid grid-cols-2 gap-4">
        <FormRow label={t("Fournisseur")}>
          <Select
            name="supplier_id"
            required
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
          >
            <option value="">—</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </FormRow>
        <FormRow label={t("SKU Fournisseur")}>
          <Input
            name="auth_number_supplier"
            required
            value={authNumber}
            onChange={(e) => setAuthNumber(e.target.value)}
            placeholder={t("ARI3956")}
          />
        </FormRow>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <FormRow label={t("Date de réception")}>
          <Input
            type="date"
            name="received_date"
            required
            value={receivedDate}
            onChange={(e) => setReceivedDate(e.target.value)}
          />
        </FormRow>
        <FormRow label={t("N° de facture fournisseur")}>
          <Input
            name="invoice_number"
            required
            value={invoiceNumber}
            onChange={(e) => setInvoiceNumber(e.target.value)}
          />
        </FormRow>
      </div>

      {/*
        Ligne a part, pleine largeur, avec une phrase d'explication : ce libelle
        long ne tient pas dans une demi-colonne (il passait sur 2 lignes et
        decalait les champs), et la distinction avec la date de reception
        et la fabrication en atelier doit rester evidente.
      */}
      <FormRow label={t("Année de fabrication d'origine (LV / Hermès) — optionnel")}>
        <Input
          type="number"
          name="factory_year"
          inputMode="numeric"
          min={1800}
          max={2100}
          step={1}
          placeholder={t("ex : 2019")}
          className="sm:w-48"
        />
        <p className="mt-1 text-xs text-paper/40">
          {t("Année initiale de fabrication du sac par la maison (Louis Vuitton ou Hermès) — pas la date de réception, ni la fabrication en atelier.")}
        </p>
      </FormRow>

      <div className="grid grid-cols-2 gap-4">
        <label className="flex items-center gap-2 text-sm text-paper/70">
          <input
            type="checkbox"
            name="size_verified"
            required
            checked={sizeOk}
            onChange={(e) => setSizeOk(e.target.checked)}
            className="accent-gold"
          />
          {t("Taille conforme (OK)")}
        </label>
        <label className="flex items-center gap-2 text-sm text-paper/70">
          <input
            type="checkbox"
            name="canvas_verified"
            required
            checked={canvasOk}
            onChange={(e) => setCanvasOk(e.target.checked)}
            className="accent-gold"
          />
          {t("Toile conforme (OK)")}
        </label>
      </div>

      <FormRow label={t("Photo (optionnel)")}>
        <PhotoPickerInline onChange={setPhotoFile} />
        <p className="mb-1 mt-3 text-xs text-paper/40">{t("ou un lien vers le Drive de la société")}</p>
        <Input
          type="url"
          name="photos_link"
          placeholder={t("https://drive.google.com/…")}
        />
      </FormRow>

      <Button type="submit" disabled={!canSubmit || isPending}>
        {isPending ? t("Création…") : t("Créer le sac")}
      </Button>
    </form>
  );
}
