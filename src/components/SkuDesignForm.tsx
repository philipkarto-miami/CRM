"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { saveSkuDesign } from "@/app/(app)/catalogue/actions";
import { PhotoDropzone } from "@/components/PhotoDropzone";
import { RenameDesignForm } from "@/components/RenameDesignForm";
import { SkuStepsEditor } from "@/components/SkuStepsEditor";
import { FormRow, Input, Select } from "@/components/ui/Field";
import {
  checkAvailability,
  describeAvailability,
  type CollectionDesign,
} from "@/lib/collection";
import {
  COMMERCIAL_EDITIONS,
  EXECUTIONS,
  executionInfo,
  recipeWarnings,
  templateSteps,
  type ExecutionKey,
} from "@/lib/execution";
import {
  COLOR_NONE,
  PHOTO_GROUPS,
  SKU_COLORS,
  photoGroupOf,
  planDesignChanges,
  type DesignRow,
} from "@/lib/sku";
import type { RecipeStepOption } from "@/lib/stages";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

type ModelOption = { id: string; brand: string; name: string; baseSize: string | null };
type ColorPhotos = { front: string | null; back: string | null };
type Recipe = Record<string, number | string>;

const chipBase =
  "flex cursor-pointer select-none items-center gap-2 rounded-sm border px-3 py-1.5 text-sm transition-colors";
const chipOn = "border-gold bg-gold/10 text-paper";
const chipOff = "border-line text-paper/60 hover:border-gold/50";

export function SkuDesignForm({
  design,
  edition,
  models,
  rows,
  allSkus,
  photos,
  stepOptions,
  recipes,
  divergentColors,
  referenceRecipe,
  execution: initialExecution,
  commercialEdition: initialCommercial,
  maxUnits: initialMaxUnits,
  designName: initialDesignName,
  collection,
  bagsCount,
  ordersCount,
  error,
}: {
  design: string;
  edition: string | null;
  models: ModelOption[];
  rows: DesignRow[];
  allSkus: string[];
  // Photos existantes, par couleur et groupe de modeles (cle :
  // "<COLOR_NONE ou code couleur>__<groupe>", ex : "BLK__speedy-35-40").
  photos: Record<string, ColorPhotos>;
  // Etapes de fabrication disponibles, recette actuelle de chaque couleur,
  // couleurs dont les codes n'ont pas tous la meme recette (heritage), et
  // recette de depart d'une couleur ajoutee.
  stepOptions: RecipeStepOption[];
  recipes: Record<string, Recipe>;
  divergentColors: string[];
  referenceRecipe: Recipe;
  // Execution, edition commerciale et plafond du design (line sheet, migration 0035).
  execution: ExecutionKey | null;
  commercialEdition: string | null;
  maxUnits: number | null;
  // Nom lisible du design (Square Painted) et matrice des editions.
  designName: string | null;
  collection: CollectionDesign[];
  bagsCount: number;
  ordersCount: number;
  error?: string;
}) {
  const t = useT();
  const modelIds = useMemo(() => new Set(models.map((m) => m.id)), [models]);
  const managed = useMemo(() => rows.filter((r) => r.modelId && modelIds.has(r.modelId)), [rows, modelIds]);

  const [selectedModels, setSelectedModels] = useState<Set<string>>(
    () => new Set(managed.map((r) => r.modelId as string))
  );
  const [selectedColors, setSelectedColors] = useState<Set<string>>(
    () => new Set(managed.map((r) => r.colorCode ?? COLOR_NONE))
  );
  const [photosPicked, setPhotosPicked] = useState(0);
  const [recipeTouched, setRecipeTouched] = useState<Set<string>>(() => new Set());
  const [activeColor, setActiveColor] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [execution, setExecution] = useState<ExecutionKey | "">(initialExecution ?? "");
  const [commercial, setCommercial] = useState(initialCommercial ?? "");
  const [maxUnits, setMaxUnits] = useState(initialMaxUnits ? String(initialMaxUnits) : "");
  const [designName, setDesignName] = useState(initialDesignName ?? "");
  const [lineTouched, setLineTouched] = useState(false);
  // Etapes cochees de chaque couleur (pour comparer a l'execution) et recette
  // type appliquee a la main (numero d'application : remonte l'editeur).
  const [recipeCodes, setRecipeCodes] = useState<Record<string, string[]>>({});
  const [templateNonce, setTemplateNonce] = useState<Record<string, number>>({});

  const allSkuSet = useMemo(() => new Set(allSkus), [allSkus]);

  const groups = useMemo(() => {
    const map = new Map<string, { key: string; brand: string; name: string; items: ModelOption[] }>();
    for (const m of models) {
      const key = `${m.brand}|${m.name}`;
      const group = map.get(key) ?? { key, brand: m.brand, name: m.name, items: [] };
      group.items.push(m);
      map.set(key, group);
    }
    return [...map.values()];
  }, [models]);

  const plan = useMemo(
    () =>
      planDesignChanges({
        design,
        rows,
        models: models.map((m) => ({
          id: m.id,
          name: m.name,
          label: [m.brand, m.name, m.baseSize].filter(Boolean).join(" "),
          baseSize: m.baseSize,
        })),
        selectedModelIds: [...selectedModels],
        selectedColorKeys: [...selectedColors],
        allSkus: allSkuSet,
      }),
    [design, rows, models, selectedModels, selectedColors, allSkuSet]
  );

  // Couleurs cochees, dans l'ordre d'affichage : une paire de photos chacune.
  const photoSlots = useMemo(() => {
    const slots: { key: string; label: string; swatch: string | null }[] = [];
    if (selectedColors.has(COLOR_NONE)) slots.push({ key: COLOR_NONE, label: t("Sans couleur"), swatch: null });
    for (const c of SKU_COLORS) {
      if (selectedColors.has(c.code)) slots.push({ key: c.code, label: c.label, swatch: c.swatch });
    }
    return slots;
  }, [selectedColors]);

  // Groupes de photos concernes : ceux des modeles coches (Speedy 25-30,
  // Speedy 35-40, Keepall, Neverfull, Birkin), dans l'ordre d'affichage.
  const photoGroups = useMemo(() => {
    const keys = new Set<string>();
    for (const m of models) {
      if (!selectedModels.has(m.id)) continue;
      const g = photoGroupOf(m.name, m.baseSize);
      if (g) keys.add(g);
    }
    return PHOTO_GROUPS.filter((g) => keys.has(g.key));
  }, [models, selectedModels]);

  // Recettes modifiees pour des couleurs encore cochees (une couleur decochee
  // n'est plus envoyee : ses modifications sont ignorees).
  const touchedRecipes = [...recipeTouched].filter((k) => selectedColors.has(k));
  const divergent = useMemo(() => new Set(divergentColors), [divergentColors]);
  const activeKey = photoSlots.some((s) => s.key === activeColor) ? activeColor : photoSlots[0]?.key ?? null;

  function markRecipe(key: string) {
    setRecipeTouched((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
  }

  const stepName = useMemo(() => new Map(stepOptions.map((s) => [s.code, s.name])), [stepOptions]);
  const templateRecipe = useMemo(
    () => Object.fromEntries(Object.entries(templateSteps(execution)).filter(([code]) => stepName.has(code))),
    [execution, stepName]
  );
  function setCodes(key: string, codes: string[]) {
    setRecipeCodes((prev) => (prev[key]?.join("|") === codes.join("|") ? prev : { ...prev, [key]: codes }));
  }
  function applyTemplate(key: string) {
    setTemplateNonce((prev) => ({ ...prev, [key]: (prev[key] ?? 0) + 1 }));
    markRecipe(key);
  }

  const picked = useMemo(() => collection.find((d) => d.name === designName) ?? null, [collection, designName]);
  const gamme = useMemo(
    () =>
      picked
        ? checkAvailability(
            picked.availability,
            models.filter((m) => selectedModels.has(m.id)).map((m) => ({ name: m.name, baseSize: m.baseSize }))
          )
        : null,
    [picked, models, selectedModels]
  );

  // Choisir un design de la matrice : edition et execution suivent (les modeles
  // restent a toi, la gamme officielle te dit ce qui manque).
  function pickDesign(name: string) {
    setDesignName(name);
    const d = collection.find((c) => c.name === name);
    if (d) {
      setCommercial(d.edition);
      setExecution(d.execution ?? "");
    }
    setLineTouched(true);
  }

  // Coche un modele manquant ("Speedy 25").
  function tickModel(label: string) {
    const cut = label.lastIndexOf(" ");
    const family = label.slice(0, cut).toLowerCase();
    const size = label.slice(cut + 1).toUpperCase();
    const model = models.find((m) => m.name.toLowerCase().includes(family) && (m.baseSize ?? "").toUpperCase() === size);
    if (model) setSelectedModels((prev) => new Set(prev).add(model.id));
  }

  const hasChanges =
    plan.create.length > 0 ||
    plan.remove.length > 0 ||
    photosPicked > 0 ||
    touchedRecipes.length > 0 ||
    lineTouched;
  const canSubmit = hasChanges && selectedModels.size > 0 && selectedColors.size > 0 && !submitting;

  function toggle(set: Set<string>, value: string): Set<string> {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    return next;
  }

  function toggleGroup(items: ModelOption[]) {
    setSelectedModels((prev) => {
      const next = new Set(prev);
      const allOn = items.every((m) => next.has(m.id));
      for (const m of items) {
        if (allOn) next.delete(m.id);
        else next.add(m.id);
      }
      return next;
    });
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (plan.remove.length > 0) {
      const ok = window.confirm(
        t("{count} code(s) PK seront supprimés du catalogue ({list}). Continuer ?", {
          count: plan.remove.length,
          list: plan.remove
            .slice(0, 5)
            .map((r) => r.sku)
            .join(", ") + (plan.remove.length > 5 ? "…" : ""),
        })
      );
      if (!ok) {
        e.preventDefault();
        return;
      }
    }
    setSubmitting(true);
  }

  const submitLabel = submitting
    ? t("Enregistrement…")
    : t("Enregistrer{p1}{p2}{p3}{p4}", { p1: plan.create.length > 0 ? ` · +${plan.create.length}` : "", p2: plan.remove.length > 0 ? ` · −${plan.remove.length}` : "", p3: photosPicked > 0 ? (" · " + t("photos")) : "", p4: touchedRecipes.length > 0 ? (" · " + t("recette")) : "" });

  return (
    <div className="pb-20">
      <p className="text-xs uppercase tracking-widest2 text-gold">
        <Link href="/catalogue" className="text-paper/45 hover:text-gold">
          {t("Catalogue")}
        </Link>{" "}
        <span className="text-paper/45">/</span> {t("PK")}{design}
      </p>
      <h2 className="mt-0.5 font-serif text-2xl text-paper">{initialDesignName ?? t("PK{design}", { design })}</h2>
      <p className="mt-1 text-sm text-paper/55">
        {initialDesignName ? (t("PK{design}", { design }) + " · ") : ""}
        {rows.length} {rows.length > 1 ? t("codes") : t("code")} {t("PK")}{edition ? ` · ${edition}` : ""}{t(". Coche les modèles et les couleurs applicables : les codes manquants sont créés, ceux que tu décoches sont supprimés.")}
      </p>
      <RenameDesignForm
        design={design}
        codes={rows.map((r) => r.sku)}
        allSkus={allSkus}
        bagsCount={bagsCount}
        ordersCount={ordersCount}
      />

      {error && <p className="mt-4 text-sm text-danger">{t("Erreur :")} {error}</p>}

      <form action={saveSkuDesign} onSubmit={handleSubmit}>
        <input type="hidden" name="design" value={design} />

        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-6">
            <div className="card rounded-sm p-5">
              <h3 className="mb-1 font-serif text-[17px] text-paper">{t("Modèles de sac")}</h3>
              <p className="mb-3.5 text-xs text-paper/55">{t("Les modèles cochés existent pour ce design.")}</p>
              <div className="space-y-3">
                {groups.map((group) => {
                  const allOn = group.items.every((m) => selectedModels.has(m.id));
                  return (
                    <div key={group.key} className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleGroup(group.items)}
                        className="w-28 shrink-0 text-left text-sm text-paper/80 hover:text-gold"
                        title={allOn ? t("Tout décocher") : t("Tout cocher")}
                      >
                        {group.name}
                        <span className="block text-[10px] uppercase tracking-wide text-paper/40">{group.brand}</span>
                      </button>
                      {group.items.map((m) => {
                        const on = selectedModels.has(m.id);
                        return (
                          <label key={m.id} className={cn(chipBase, on ? chipOn : chipOff)}>
                            <input
                              type="checkbox"
                              name="model_ids"
                              value={m.id}
                              checked={on}
                              onChange={() => setSelectedModels((prev) => toggle(prev, m.id))}
                              className="accent-gold"
                            />
                            {m.baseSize ?? "—"}
                          </label>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="card rounded-sm p-5">
              <h3 className="mb-1 font-serif text-[17px] text-paper">{t("Couleurs")}</h3>
              <p className="mb-3.5 text-xs text-paper/55">
                {t("« Sans couleur » = codes sans lettre de couleur (les anciens codes). Cocher une couleur ajoute de nouveaux codes, sans toucher aux existants.")}
              </p>
              <div className="flex flex-wrap gap-2">
                <label className={cn(chipBase, selectedColors.has(COLOR_NONE) ? chipOn : chipOff)}>
                  <input
                    type="checkbox"
                    name="colors"
                    value={COLOR_NONE}
                    checked={selectedColors.has(COLOR_NONE)}
                    onChange={() => setSelectedColors((prev) => toggle(prev, COLOR_NONE))}
                    className="accent-gold"
                  />
                  {t("Sans couleur")}
                </label>
                {SKU_COLORS.map((c) => {
                  const on = selectedColors.has(c.code);
                  return (
                    <label key={c.code} className={cn(chipBase, on ? chipOn : chipOff)}>
                      <input
                        type="checkbox"
                        name="colors"
                        value={c.code}
                        checked={on}
                        onChange={() => setSelectedColors((prev) => toggle(prev, c.code))}
                        className="accent-gold"
                      />
                      <span
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10"
                        style={{ background: c.swatch }}
                      />
                      {t(c.label)}
                      <span className="font-mono text-[11px] text-paper/45">{c.code}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="card rounded-sm p-5">
              <h3 className="mb-1 font-serif text-[17px] text-paper">{t("Exécution et édition")}</h3>
              <p className="mb-3 text-xs text-paper/55">
                {t("Valable pour tout le design. L'exécution sert de repère : l'écran prévient si une recette ne lui correspond pas, sans jamais bloquer.")}
              </p>
              {(collection.length > 0 || designName) && (
                <div className="mb-4">
                  <FormRow label={t("Design de la collection")}>
                    <Select value={designName} onChange={(e) => pickDesign(e.target.value)}>
                      <option value="">{t("— hors collection")}</option>
                      {designName && !picked && <option value={designName}>{designName} {t("(hors matrice)")}</option>}
                      {COMMERCIAL_EDITIONS.map((ed) => {
                        const items = collection.filter((d) => d.edition === ed);
                        return items.length === 0 ? null : (
                          <optgroup key={ed} label={ed}>
                            {items.map((d) => (
                              <option key={d.id} value={d.name}>
                                {d.name}
                              </option>
                            ))}
                          </optgroup>
                        );
                      })}
                    </Select>
                  </FormRow>
                  {picked && gamme && (
                    <div className="mt-2.5 text-xs text-paper/60">
                      <p>{t("Gamme officielle :")} {describeAvailability(picked.availability)}</p>
                      {gamme.missing.length === 0 && gamme.extra.length === 0 ? (
                        <p className="mt-1 text-paper/80">{t("✓ Les modèles cochés correspondent à la matrice.")}</p>
                      ) : (
                        <div className="mt-1.5 space-y-1.5 rounded-sm border border-gold/40 bg-gold/10 p-2.5 text-paper/80">
                          {gamme.missing.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{t("⚠ Manque :")}</span>
                              {gamme.missing.map((label) => (
                                <button
                                  key={label}
                                  type="button"
                                  onClick={() => tickModel(label)}
                                  className="rounded-sm border border-gold/60 px-1.5 py-0.5 text-[11px] hover:bg-gold/20"
                                >
                                  + {t(label)}
                                </button>
                              ))}
                            </div>
                          )}
                          {gamme.extra.length > 0 && <p>{t("⚠ Hors gamme officielle :")} {gamme.extra.join(", ")}.</p>}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {EXECUTIONS.map((e) => (
                  <button
                    key={e.key}
                    type="button"
                    onClick={() => {
                      setExecution(execution === e.key ? "" : e.key);
                      setLineTouched(true);
                    }}
                    className={cn(chipBase, execution === e.key ? chipOn : chipOff)}
                  >
                    {t(e.label)}
                  </button>
                ))}
              </div>
              {execution && <p className="mt-2.5 text-xs text-paper/55">{t(executionInfo(execution)?.hint)}</p>}
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormRow label={t("Édition commerciale")}>
                  <Select
                    value={commercial}
                    onChange={(e) => {
                      setCommercial(e.target.value);
                      setLineTouched(true);
                    }}
                  >
                    <option value="">—</option>
                    {COMMERCIAL_EDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                </FormRow>
                <FormRow label={t("Plafond de production")}>
                  <Input
                    type="number"
                    min={1}
                    step={1}
                    placeholder={t("Illimité")}
                    value={maxUnits}
                    onChange={(e) => {
                      setMaxUnits(e.target.value);
                      setLineTouched(true);
                    }}
                  />
                </FormRow>
              </div>
              {lineTouched && (
                <>
                  <input type="hidden" name="line_touched" value="1" />
                  <input type="hidden" name="execution" value={execution} />
                  <input type="hidden" name="commercial_edition" value={commercial} />
                  <input type="hidden" name="max_units" value={maxUnits} />
                  <input type="hidden" name="design_name" value={designName} />
                </>
              )}
            </div>

            <div className="card rounded-sm p-5">
              <h3 className="mb-1 font-serif text-[17px] text-paper">{t("Recette de fabrication")}</h3>
              <p className="mb-3.5 text-xs text-paper/55">
                {t("Une recette par couleur, commune à tous les modèles et toutes les tailles du design : seule la couleur change le travail. Elle s'applique à chaque code de la couleur et aux sacs qui reçoivent ensuite ce code.")}
              </p>

              {photoSlots.length === 0 ? (
                <p className="text-sm text-paper/45">{t("Coche une couleur pour régler sa recette.")}</p>
              ) : (
                <>
                  <div className="mb-4 flex flex-wrap gap-2">
                    {photoSlots.map((slot) => (
                      <button
                        key={slot.key}
                        type="button"
                        onClick={() => setActiveColor(slot.key)}
                        className={cn(chipBase, slot.key === activeKey ? chipOn : chipOff)}
                      >
                        {slot.swatch && (
                          <span
                            aria-hidden="true"
                            className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10"
                            style={{ background: slot.swatch }}
                          />
                        )}
                        {t(slot.label)}
                        {recipeTouched.has(slot.key) && <span className="text-[11px] text-gold">{t("● modifiée")}</span>}
                      </button>
                    ))}
                  </div>

                  {/* Tous les editeurs restent montes (seul l'actif est visible) pour que
                      chaque recette modifiee soit envoyee avec le formulaire. */}
                  {photoSlots.map((slot) => (
                    <div key={slot.key} className={slot.key === activeKey ? "" : "hidden"}>
                      {divergent.has(slot.key) && (
                        <div className="mb-3 rounded-sm border border-line bg-gold/5 px-3.5 py-2.5 text-xs text-paper/70">
                          {t("Les codes de cette couleur n'ont pas tous la même recette (ancien fonctionnement). Celle-ci est la plus courante.")}{" "}
                          {recipeTouched.has(slot.key) ? (
                            <span className="text-gold">{t("Elle sera appliquée à tous à l'enregistrement.")}</span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => markRecipe(slot.key)}
                              className="text-gold underline underline-offset-2"
                            >
                              {t("L'appliquer à tous les codes")}
                            </button>
                          )}
                        </div>
                      )}
                      {execution && (
                        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          {recipeWarnings(execution, recipeCodes[slot.key] ?? [], (c) => t(stepName.get(c) ?? c), t).map((w) => (
                            <span key={w} className="text-gold">
                              ⚠ {w}
                            </span>
                          ))}
                          <button
                            type="button"
                            onClick={() => applyTemplate(slot.key)}
                            className="text-paper/60 underline underline-offset-2 hover:text-gold"
                          >
                            {t("Recette type «")} {t(executionInfo(execution)?.label)} »
                          </button>
                        </div>
                      )}
                      <SkuStepsEditor
                        key={`${slot.key}-${templateNonce[slot.key] ?? 0}`}
                        fieldPrefix={`recipe__${slot.key}__`}
                        title={t("Recette — {label}", { label: slot.label })}
                        description={t("L'ordre ci-dessous est celui appliqué à chaque sac de cette couleur.")}
                        availableSteps={stepOptions}
                        initialSteps={
                          templateNonce[slot.key] ? templateRecipe : (recipes[slot.key] ?? referenceRecipe)
                        }
                        onDirty={() => markRecipe(slot.key)}
                        onCodesChange={(codes) => setCodes(slot.key, codes)}
                      />
                      {recipeTouched.has(slot.key) && (
                        <input type="hidden" name={`recipe_touched__${slot.key}`} value="1" />
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>

            <div className="card rounded-sm p-5">
              <div className="mb-3 flex items-baseline justify-between">
                <h3 className="font-serif text-[17px] text-paper">{t("Codes PK de ce design")}</h3>
                <span className="text-xs text-paper/60">
                  {plan.keep.length} {plan.keep.length > 1 ? t("existants") : t("existant")}
                  {plan.create.length > 0 && (" · " + t("+{length} à créer", { length: plan.create.length }))}
                  {plan.remove.length > 0 && (" · " + t("−{length} à supprimer", { length: plan.remove.length }))}
                </span>
              </div>

              <div className="flex max-h-80 flex-wrap gap-1.5 overflow-y-auto">
                {plan.keep.map((r) => (
                  <Link
                    key={r.sku}
                    href={`/catalogue/${r.sku}`}
                    title={t("Ouvrir ce code (recette, description)")}
                    className="rounded-sm border border-line px-2 py-1 font-mono text-xs text-paper/80 hover:border-gold"
                  >
                    {r.sku}
                  </Link>
                ))}
                {plan.create.map((c) => (
                  <span
                    key={c.sku}
                    title={t("{modelLabel} — sera créé", { modelLabel: c.modelLabel })}
                    className="rounded-sm border border-gold bg-gold/10 px-2 py-1 font-mono text-xs text-paper"
                  >
                    + {c.sku}
                  </span>
                ))}
                {plan.remove.map((r) => (
                  <span
                    key={r.sku}
                    title={t("Sera supprimé")}
                    className="rounded-sm border border-danger px-2 py-1 font-mono text-xs text-danger line-through"
                  >
                    {r.sku}
                  </span>
                ))}
                {rows.length === 0 && <p className="text-sm text-paper/45">{t("Aucun code.")}</p>}
              </div>

              {plan.conflicts.length > 0 && (
                <p className="mt-3 text-xs text-paper/55">
                  {plan.conflicts.length > 1
                    ? t("{count} codes existent déjà dans un autre design et seront ignorés ({list}).", {
                        count: plan.conflicts.length,
                        list: plan.conflicts.slice(0, 3).map((c) => c.sku).join(", ") + (plan.conflicts.length > 3 ? "…" : ""),
                      })
                    : t("{count} code existe déjà dans un autre design et sera ignoré ({list}).", {
                        count: plan.conflicts.length,
                        list: plan.conflicts.map((c) => c.sku).join(", "),
                      })}
                </p>
              )}
              <p className="mt-3 text-[11px] text-paper/50">
                {t("Les nouveaux codes reprennent l'édition, la description et la recette d'un code existant et les photos de leur couleur. Un code déjà utilisé par un sac n'est jamais supprimé.")}
              </p>
            </div>

            <div className="card rounded-sm p-5">
              <h3 className="mb-1 font-serif text-[17px] text-paper">{t("Photos")}</h3>
              <p className="mb-3.5 text-xs text-paper/55">
                {t("Recto et verso pour chaque couleur et chaque groupe de modèles coché. Une photo s'applique à tous les codes du groupe, dans cette couleur.")}
              </p>
              <Link
                href={`/catalogue/photos-site?design=${encodeURIComponent(design)}`}
                className="mb-4 inline-block text-xs text-gold underline underline-offset-2"
              >
                {t("Récupérer les photos depuis philipkarto.com →")}
              </Link>
              {photoSlots.length === 0 || photoGroups.length === 0 ? (
                <p className="text-sm text-paper/45">{t("Coche un modèle et une couleur pour ajouter les photos.")}</p>
              ) : (
                <div className="space-y-5">
                  {photoSlots.map((slot) => (
                    <div key={slot.key}>
                      <p className="mb-2 flex items-center gap-2 text-sm text-paper/80">
                        {slot.swatch && (
                          <span
                            aria-hidden="true"
                            className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10"
                            style={{ background: slot.swatch }}
                          />
                        )}
                        {t(slot.label)}
                      </p>
                      <div className="space-y-3 border-l border-line pl-3.5">
                        {photoGroups.map((group) => {
                          const field = `${slot.key}__${group.key}`;
                          return (
                            <div key={group.key}>
                              <p className="mb-1.5 text-xs text-paper/60">{t(group.label)}</p>
                              <div className="flex gap-3">
                                <PhotoDropzone
                                  name={`photo__${field}`}
                                  label={t("Recto")}
                                  existingUrl={photos[field]?.front ?? null}
                                  onPick={() => setPhotosPicked((n) => n + 1)}
                                />
                                <PhotoDropzone
                                  name={`photo_back__${field}`}
                                  label={t("Verso")}
                                  existingUrl={photos[field]?.back ?? null}
                                  onPick={() => setPhotosPicked((n) => n + 1)}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-between border-t border-line bg-bone px-4 py-3.5 md:left-64 md:px-8">
          <p className="text-xs text-paper/55">
            {hasChanges ? t("Modifications non enregistrées.") : t("Aucune modification.")}
          </p>
          <div className="flex gap-2.5">
            <Link href="/catalogue" className="rounded-sm border border-line px-4 py-2 text-sm text-paper/70 hover:border-gold">
              {t("Retour")}
            </Link>
            <button
              type="submit"
              disabled={!canSubmit}
              className="rounded-sm bg-gold px-4 py-2 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitLabel}
            </button>
          </div>
        </div>
      </form>

      {plan.orphans.length > 0 && (
        <div className="card mt-6 max-w-xl rounded-sm p-5">
          <h3 className="mb-1 font-serif text-[17px] text-paper">{t("Sans modèle rattaché")}</h3>
          <p className="mb-3 text-xs text-paper/55">
            {t("Ces codes n'ont pas de modèle de sac : ils ne sont pas gérés ici. Ouvre-les pour choisir leur modèle.")}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {plan.orphans.map((r) => (
              <Link
                key={r.sku}
                href={`/catalogue/${r.sku}`}
                className="rounded-sm border border-line px-2 py-1 font-mono text-xs text-paper/70 hover:border-gold"
              >
                {r.sku}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
