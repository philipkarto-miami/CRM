"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LOCALES, LOCALE_COOKIE, LOCALE_NAMES, type Locale } from "@/lib/i18n/config";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

// Drapeaux dessinés en SVG (les émojis de drapeaux ne s'affichent pas sous Windows).
// Rendus dans un cercle : le dessin est recadré au centre (à gauche pour les États-Unis,
// pour garder le carré étoilé visible).
function FlagArt({ code }: { code: Locale }) {
  if (code === "fr") {
    return (
      <svg viewBox="0 0 30 20" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
        <rect width="10" height="20" fill="#0055A4" />
        <rect x="10" width="10" height="20" fill="#FFFFFF" />
        <rect x="20" width="10" height="20" fill="#EF4135" />
      </svg>
    );
  }
  if (code === "es") {
    return (
      <svg viewBox="0 0 30 20" preserveAspectRatio="xMidYMid slice" className="h-full w-full" aria-hidden="true">
        <rect width="30" height="20" fill="#AA151B" />
        <rect y="5" width="30" height="10" fill="#F1BF00" />
      </svg>
    );
  }
  // en : États-Unis (l'atelier est à Miami, dates et nombres en en-US).
  const stripe = 20 / 13;
  const stars: { x: number; y: number }[] = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) stars.push({ x: 1.7 + col * 2.9, y: 1.8 + row * 2.3 });
  }
  return (
    <svg viewBox="0 0 30 20" preserveAspectRatio="xMinYMid slice" className="h-full w-full" aria-hidden="true">
      <rect width="30" height="20" fill="#FFFFFF" />
      {Array.from({ length: 7 }, (_, i) => (
        <rect key={i} y={i * 2 * stripe} width="30" height={stripe} fill="#B22234" />
      ))}
      <rect width="12" height={stripe * 7} fill="#3C3B6E" />
      {stars.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r="0.55" fill="#FFFFFF" />
      ))}
    </svg>
  );
}

function Flag({ code, className }: { code: Locale; className?: string }) {
  return (
    <span className={cn("block shrink-0 overflow-hidden rounded-full", className)}>
      <FlagArt code={code} />
    </span>
  );
}

// Choix de la langue : un drapeau rond en haut à droite ; un clic déroule les autres
// drapeaux. La langue est retenue dans un cookie (par appareil : chaque tablette de
// l'atelier garde la sienne) puis la page est rechargée côté serveur pour tout
// traduire d'un coup.
export function LanguageSwitcher({ variant = "crm" }: { variant?: "crm" | "atelier" | "sidebar" }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const atelier = variant === "atelier";
  const sidebar = variant === "sidebar";

  // Ferme le menu au clic / toucher ailleurs et sur Échap.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("touchstart", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("touchstart", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function choose(next: Locale) {
    setOpen(false);
    if (next === locale) return;
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    startTransition(() => router.refresh());
  }

  const others = LOCALES.filter((code) => code !== locale);

  return (
    <div ref={rootRef} className={atelier ? "af-lang" : "relative inline-block"}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t("Langue")} : ${LOCALE_NAMES[locale].name}`}
        title={LOCALE_NAMES[locale].name}
        onClick={() => setOpen((v) => !v)}
        className={
          atelier
            ? cn("af-lang__btn", open && "af-lang__btn--on", pending && "af-lang__btn--busy")
            : cn(
                "flex h-7 w-7 items-center justify-center rounded-full ring-1 transition focus-visible:outline-none focus-visible:ring-2",
                sidebar
                  ? "ring-white/30 hover:ring-goldBright focus-visible:ring-goldBright"
                  : "ring-line hover:ring-gold focus-visible:ring-gold",
                open && (sidebar ? "ring-goldBright" : "ring-gold"),
                pending && "opacity-60"
              )
        }
      >
        <Flag code={locale} className={atelier ? "h-8 w-8" : "h-6 w-6"} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={t("Langue")}
          className={
            atelier
              ? "af-lang__menu pk-pop"
              : cn(
                  "pk-pop absolute right-0 top-full z-50 mt-2 min-w-[10rem] rounded-sm border p-1 shadow-lg",
                  sidebar ? "border-white/15 bg-[#1b1b1b]" : "border-line bg-bone"
                )
          }
        >
          {others.map((code) => (
            <button
              key={code}
              type="button"
              role="menuitem"
              lang={code}
              onClick={() => choose(code)}
              className={
                atelier
                  ? "af-lang__item"
                  : cn(
                      "flex w-full items-center gap-3 rounded-sm px-2.5 py-2 text-left text-sm transition-colors",
                      sidebar ? "text-white hover:bg-white/10" : "text-paper hover:bg-gold/10"
                    )
              }
            >
              <Flag code={code} className={atelier ? "h-8 w-8" : "h-6 w-6"} />
              <span>{LOCALE_NAMES[code].name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
