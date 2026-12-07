"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/database";
import { LogoutButton } from "@/components/LogoutButton";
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

  return (
    <>
      <div className="px-6 py-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/philip-karto-logo-white.avif" alt={t("Philip Karto")} className="h-6 w-auto" />
        <p className="mt-2 text-[0.7rem] uppercase tracking-widest2 text-gold">{t("Atelier CRM")}</p>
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
        <p className="text-sm text-white/80">{fullName}</p>
        <p className="mb-3 text-xs uppercase tracking-widest2 text-white/30">{role}</p>
        <div className="flex items-center gap-4">
          <LogoutButton />
          {unlocked && (
            <form action={lockSections}>
              <button
                type="submit"
                className="text-xs uppercase tracking-widest2 text-white/50 hover:text-goldBright"
              >
                {t("Verrouiller")}
              </button>
            </form>
          )}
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
