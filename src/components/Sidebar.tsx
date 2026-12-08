"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/database";
import { LogoutButton, footerIconButton } from "@/components/LogoutButton";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { useT } from "@/lib/i18n/client";
import { isProtectedPath } from "@/lib/access";
import { lockSections } from "@/app/(app)/unlock/actions";

const NAV: { href: string; label: string; roles?: UserRole[] }[] = [
  { href: "/dashboard", label: "Tableau de bord" },
  { href: "/catalogue", label: "Catalogue produits" },
  { href: "/bags", label: "Stock" },
  { href: "/production", label: "Atelier" },
  { href: "/orders", label: "Commandes" },
  { href: "/customers", label: "Clients Pro" },
  { href: "/suppliers", label: "Fournisseurs" },
  { href: "/settings/collection", label: "Collection", roles: ["admin"] },
  { href: "/settings/stages", label: "Etapes de fabrication", roles: ["admin"] },
  { href: "/settings/couleurs", label: "Couleurs des anciens codes", roles: ["admin"] },
  { href: "/settings/users", label: "Utilisateurs", roles: ["admin"] },
  { href: "/settings/access", label: "Code d'accès", roles: ["admin"] },
];

// Cadenas des sections protégées par le code d'accès (fermé tant que le code n'a
// pas été saisi, ouvert ensuite).
function Padlock({ open }: { open: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="shrink-0 opacity-70">
      <rect x="3" y="7" width="10" height="7" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <path
        d={open ? "M5.5 7V4.5a2.5 2.5 0 0 1 4.9-.7" : "M5.5 7V4.5a2.5 2.5 0 0 1 5 0V7"}
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

// Initiales du rond (cjb.chapus -> CC, Max Leleu -> ML, philip@karto.com -> PK).
function initialsOf(name: string): string {
  const parts = name.split(/[\s._@-]+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] ?? "").slice(0, 2);
  return letters.toUpperCase() || "PK";
}

function SidebarContent({
  role,
  fullName,
  unlocked,
  onNavigate,
}: {
  role: UserRole;
  fullName: string;
  unlocked: boolean;
  onNavigate?: () => void;
}) {
  const t = useT();
  const pathname = usePathname();
  const roleLabel = role === "admin" ? t("Admin") : role === "atelier" ? t("Atelier") : role;

  return (
    <>
      <div className="flex items-start justify-between gap-3 px-6 py-8">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/philip-karto-logo-white.avif" alt={t("Philip Karto")} className="h-6 w-auto" />
          <p className="mt-2 text-[0.7rem] uppercase tracking-widest2 text-gold">{t("Atelier CRM")}</p>
        </div>
        <LanguageSwitcher variant="sidebar" />
      </div>

      <nav className="flex-1 space-y-1 px-3">
        {NAV.filter((item) => !item.roles || item.roles.includes(role)).map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "flex items-center justify-between gap-2 px-3 py-2 text-sm tracking-wide transition-colors",
                active
                  ? "border-l-2 border-gold bg-white/5 text-goldBright"
                  : "border-l-2 border-transparent text-white/50 hover:text-white/90"
              )}
            >
              <span>{t(item.label)}</span>
              {isProtectedPath(item.href) && <Padlock open={unlocked} />}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-white/10 px-6 py-4">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full bg-goldBright text-[11px] font-medium text-brandDark"
          >
            {initialsOf(fullName)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] leading-tight text-white/90">{fullName}</p>
            <p className="mt-0.5 text-[10px] uppercase leading-tight tracking-widest2 text-white/35">{roleLabel}</p>
          </div>
          {unlocked && (
            <form action={lockSections}>
              <button type="submit" title={t("Verrouiller")} aria-label={t("Verrouiller")} className={footerIconButton}>
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <rect x="3" y="7" width="10" height="7" rx="1" stroke="currentColor" strokeWidth="1.3" />
                  <path d="M5.5 7V4.5a2.5 2.5 0 0 1 5 0V7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
              </button>
            </form>
          )}
          <LogoutButton />
        </div>
      </div>
    </>
  );
}

export function Sidebar({ role, fullName, unlocked }: { role: UserRole; fullName: string; unlocked: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Referme le drawer a chaque changement de page (ex: retour navigateur).
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // La sidebar reste sombre (comme le bandeau noir du site philipkarto.com)
  // pendant que le reste de l'outil est clair et epure : le logo blanc
  // officiel n'existe que dans cette variante, il a besoin d'un fond sombre.
  return (
    <>
      {/* Barre mobile : hamburger + logo, visible uniquement sous md. */}
      <div className="flex h-14 shrink-0 items-center gap-3 bg-brandDark px-4 md:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={t("Ouvrir le menu")}
          className="flex h-11 w-11 items-center justify-center -ml-2 text-white/70 hover:text-white"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M2 5h16M2 10h16M2 15h16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/philip-karto-logo-white.avif" alt={t("Philip Karto")} className="h-5 w-auto" />
      </div>

      {/* Sidebar desktop, toujours visible a partir de md. */}
      <aside className="hidden h-screen w-64 shrink-0 flex-col bg-brandDark md:flex">
        <SidebarContent role={role} fullName={fullName} unlocked={unlocked} />
      </aside>

      {/* Drawer mobile : overlay + panneau glissant, memes contenus. */}
      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            aria-label={t("Fermer le menu")}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/40"
          />
          <aside className="relative flex h-full w-72 max-w-[80vw] flex-col bg-brandDark shadow-xl">
            <SidebarContent role={role} fullName={fullName} unlocked={unlocked} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}
    </>
  );
}
