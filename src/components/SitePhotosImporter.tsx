"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { importSitePhoto } from "@/app/(app)/catalogue/actions";
import { siteThumb } from "@/lib/sitephotos";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n/client";

type Photo = { key: string; src: string; side: "front" | "back" };
type Target = { sku: string; design: string; hasFront: boolean; hasBack: boolean };
export type ImporterMatch = {
  id: string;
  designName: string;
  familyLabel: string;
  colorLabel: string;
  front: Photo | null;
  back: Photo | null;
  targets: Target[];
};

type Item = { id: string; side: "front" | "back"; photo: Photo; match: ImporterMatch; replaces: number };
type Status = { state: "wait" | "run" | "ok" | "error"; message?: string };

// Ecran de validation : chaque correspondance montre le recto et le verso du site,
// les codes concernes et, si une photo existe deja, combien seraient remplacees.
// Seules les photos cochees sont importees, une par une (progression visible).
export function SitePhotosImporter({ matches }: { matches: ImporterMatch[] }) {
  const t = useT();
  const router = useRouter();

  const items = useMemo<Item[]>(
    () =>
      matches.flatMap((m) =>
        (["front", "back"] as const).flatMap((side) => {
          const photo = side === "front" ? m.front : m.back;
          if (!photo) return [];
          const replaces = m.targets.filter((t) => (side === "front" ? t.hasFront : t.hasBack)).length;
          return [{ id: `${m.id}|${side}`, side, photo, match: m, replaces }];
        })
      ),
    [matches]
  );

  // Par defaut : tout ce qui n'a pas encore de photo. Ce qui en a deja reste decoche.
  const [selected, setSelected] = useState<Set<string>>(() => new Set(items.filter((i) => i.replaces === 0).map((i) => i.id)));
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [running, setRunning] = useState(false);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const chosen = items.filter((i) => selected.has(i.id));
  const done = chosen.filter((i) => status[i.id]?.state === "ok").length;
  const failed = chosen.filter((i) => status[i.id]?.state === "error").length;

  async function run() {
    const todo = items.filter((i) => selected.has(i.id) && status[i.id]?.state !== "ok");
    if (todo.length === 0 || running) return;
    setRunning(true);
    setStatus((prev) => ({ ...prev, ...Object.fromEntries(todo.map((i) => [i.id, { state: "wait" } as Status])) }));
    for (const item of todo) {
      setStatus((prev) => ({ ...prev, [item.id]: { state: "run" } }));
      let result: { ok?: true; error?: string };
      try {
        result = await importSitePhoto({ src: item.photo.src, side: item.side, skus: item.match.targets.map((t) => t.sku) });
      } catch {
        result = { error: t("Échec de l'envoi.") };
      }
      setStatus((prev) => ({
        ...prev,
        [item.id]: result.ok ? { state: "ok" } : { state: "error", message: result.error ?? t("Erreur") },
      }));
    }
    setRunning(false);
    router.refresh();
  }

  // Regroupement par design pour la lecture.
  const groups = useMemo(() => {
    const map = new Map<string, ImporterMatch[]>();
    for (const m of matches) map.set(m.designName, [...(map.get(m.designName) ?? []), m]);
    return [...map];
  }, [matches]);

  const newCount = items.filter((i) => i.replaces === 0).length;

  return (
    <div className="pb-24">
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
        <button
          type="button"
          disabled={running}
          onClick={() => setSelected(new Set(items.filter((i) => i.replaces === 0).map((i) => i.id)))}
          className="text-gold underline underline-offset-2 disabled:opacity-40"
        >
          {t("Cocher les nouvelles (")}{newCount})
        </button>
        <button
          type="button"
          disabled={running}
          onClick={() => setSelected(new Set(items.map((i) => i.id)))}
          className="text-paper/60 underline underline-offset-2 disabled:opacity-40"
        >
          {t("Tout cocher")}
        </button>
        <button
          type="button"
          disabled={running}
          onClick={() => setSelected(new Set())}
          className="text-paper/60 underline underline-offset-2 disabled:opacity-40"
        >
          {t("Tout décocher")}
        </button>
      </div>

      <div className="space-y-8">
        {groups.map(([name, list]) => (
          <section key={name}>
            <p className="eyebrow mb-2">{name}</p>
            <div className="space-y-3">
              {list.map((m) => (
                <div key={m.id} className="card rounded-sm p-3.5">
                  <div className="flex flex-wrap gap-4">
                    <div className="flex gap-3">
                      {(["front", "back"] as const).map((side) => {
                        const item = items.find((i) => i.id === `${m.id}|${side}`);
                        if (!item) {
                          return (
                            <div
                              key={side}
                              className="flex h-40 w-[7.5rem] items-center justify-center rounded-sm border border-dashed border-line text-[11px] text-paper/35"
                            >
                              {side === "front" ? t("Pas de recto") : t("Pas de verso")}
                            </div>
                          );
                        }
                        const on = selected.has(item.id);
                        const st = status[item.id];
                        return (
                          <label key={side} className="relative block w-[7.5rem] cursor-pointer select-none">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={siteThumb(item.photo.src, 300)}
                              alt={`${side === "front" ? "Recto" : "Verso"} ${m.designName} ${m.colorLabel}`}
                              loading="lazy"
                              className={cn(
                                "h-40 w-full rounded-sm border bg-black/[0.03] object-cover transition-opacity",
                                on ? "border-gold" : "border-line opacity-60"
                              )}
                            />
                            <input
                              type="checkbox"
                              checked={on}
                              disabled={running}
                              onChange={() => toggle(item.id)}
                              className="absolute left-1.5 top-1.5 h-4 w-4 accent-gold"
                            />
                            <span className="mt-1 block text-[11px] text-paper/60">
                              {side === "front" ? t("Recto") : t("Verso")}
                              {item.replaces > 0 && <span className="text-gold"> {t("· remplace")} {item.replaces}</span>}
                            </span>
                            {st && st.state !== "wait" && (
                              <span
                                className={cn(
                                  "absolute inset-x-0 bottom-6 mx-1 rounded-sm px-1 py-0.5 text-center text-[10px]",
                                  st.state === "ok" && "bg-gold text-ink",
                                  st.state === "run" && "bg-ink/80 text-paper",
                                  st.state === "error" && "bg-danger text-white"
                                )}
                              >
                                {st.state === "ok" ? t("✓ importée") : st.state === "run" ? t("envoi…") : t("✗ échec")}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>

                    <div className="min-w-0 flex-1 basis-56">
                      <p className="text-sm text-paper/85">
                        {m.familyLabel} · {m.colorLabel}
                      </p>
                      <p className="mt-1 text-xs text-paper/50">
                        {m.targets.length} {m.targets.length > 1 ? t("codes") : t("code")} :{" "}
                        <span className="font-mono">
                          {m.targets
                            .slice(0, 4)
                            .map((t) => t.sku)
                            .join(", ")}
                          {m.targets.length > 4 ? ` +${m.targets.length - 4}` : ""}
                        </span>
                      </p>
                      {(["front", "back"] as const).map((side) => {
                        const st = status[`${m.id}|${side}`];
                        return st?.state === "error" ? (
                          <p key={side} className="mt-1 text-xs text-danger">
                            {side === "front" ? t("Recto") : t("Verso")} : {st.message}
                          </p>
                        ) : null;
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 flex items-center justify-between border-t border-line bg-bone px-4 py-3.5 md:left-64 md:px-8">
        <p className="text-xs text-paper/55">
          {running
            ? t("Import en cours : {p1} / {length}", { p1: done + failed, length: chosen.length })
            : chosen.length === 0
              ? t("Coche les photos à importer.")
              : t("{count} photo(s) cochée(s)", { count: chosen.length }) +
                (done > 0 ? " · " + t("{count} importée(s)", { count: done }) : "") +
                (failed > 0 ? " · " + t("{count} en échec", { count: failed }) : "")}
        </p>
        <button
          type="button"
          onClick={run}
          disabled={running || chosen.length === 0 || chosen.every((i) => status[i.id]?.state === "ok")}
          className="rounded-sm bg-gold px-4 py-2 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-40"
        >
          {running ? t("Import…") : failed > 0 ? t("Réessayer les échecs") : t("Importer {p1} {p2}", { p1: chosen.length > 0 ? chosen.length : "", p2: chosen.length > 1 ? t("photos") : t("photo") })}
        </button>
      </div>
    </div>
  );
}
