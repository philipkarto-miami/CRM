"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LOCALES, LOCALE_COOKIE, LOCALE_NAMES, type Locale } from "@/lib/i18n/config";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

// Choix de la langue (FR / EN / ES), en haut a droite. La langue est retenue dans un
// cookie (par appareil : chaque tablette de l'atelier garde la sienne) puis la page
// est rechargee cote serveur pour tout traduire d'un coup.
export function LanguageSwitcher({ variant = "crm" }: { variant?: "crm" | "atelier" }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function choose(next: Locale) {
    if (next === locale) return;
    document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    startTransition(() => router.refresh());
  }

  return (
    <div
      role="group"
      aria-label={t("Langue")}
      className={variant === "atelier" ? "af-lang" : cn("inline-flex overflow-hidden rounded-sm border border-line bg-bone", pending && "opacity-60")}
    >
      {LOCALES.map((code) => {
        const active = code === locale;
        return (
          <button
            key={code}
            type="button"
            lang={code}
            title={LOCALE_NAMES[code].name}
            aria-pressed={active}
            onClick={() => choose(code)}
            className={
              variant === "atelier"
                ? cn("af-lang__btn", active && "af-lang__btn--on")
                : cn(
                    "px-2.5 py-1 text-[11px] font-medium tracking-wider transition-colors",
                    active ? "bg-gold text-white" : "text-paper/55 hover:text-paper"
                  )
            }
          >
            {LOCALE_NAMES[code].short}
          </button>
        );
      })}
    </div>
  );
}
