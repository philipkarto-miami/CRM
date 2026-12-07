import type { Metadata } from "next";
import "./globals.css";
import { getLocale, t } from "@/lib/i18n/server";
import { dictionaryFor } from "@/lib/i18n/dictionary";
import { I18nProvider } from "@/lib/i18n/client";

// Note : on utilise volontairement des piles de polices systeme (pas de
// next/font/google) pour que le build ne depende d'aucun acces reseau a
// Google Fonts — plus robuste en CI/deploiement. Si tu veux une police plus
// editoriale (ex: Playfair Display), tu peux la re-brancher via next/font/google
// une fois le projet chez toi, ou l'auto-heberger via next/font/local.

export function generateMetadata(): Metadata {
  return {
    title: "Philip Karto — Atelier CRM",
    description: t("Suivi des stocks, achats/ventes et fabrication des sacs — Atelier Philip Karto"),
  };
}

// La langue (cookie pk_lang) rend toutes les pages dynamiques : le CRM est de toute
// facon reserve aux utilisateurs connectes.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = getLocale();
  return (
    <html lang={locale}>
      <body className="font-sans antialiased">
        <I18nProvider locale={locale} dict={dictionaryFor(locale)}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
