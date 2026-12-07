// Code d'accès aux sections sensibles (migration 0037).
// Aucun import serveur : utilisé par le middleware, la sidebar et les actions.

// Cookie de session (httpOnly) qui porte le jeton de déverrouillage. Sans durée :
// il disparaît quand le navigateur se ferme. Le serveur le contrôle à chaque page
// protégée, et il n'est valable que 24 h côté base.
export const UNLOCK_COOKIE = "pk_unlock";

// Sections protégées : Catalogue produits, Commandes, Fournisseurs, Clients Pro.
export const PROTECTED_PREFIXES = ["/catalogue", "/orders", "/suppliers", "/customers"] as const;

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string | null | undefined): value is string => !!value && UUID.test(value);

export const DEFAULT_AFTER_UNLOCK = "/catalogue";

// Page de destination après la saisie du code : uniquement une page protégée de
// ce site (jamais une adresse externe, ni "//autre-site", ni un chemin avec "\").
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\\\u0000-\u001f]/.test(next)) {
    return DEFAULT_AFTER_UNLOCK;
  }
  const path = next.split(/[?#]/)[0];
  return isProtectedPath(path) ? next : DEFAULT_AFTER_UNLOCK;
}

// Réponse des fonctions SQL section_pin_unlock / section_pin_change.
export type PinResult = {
  status?: "ok" | "bad" | "locked" | "denied" | "forbidden" | "invalid";
  token?: string;
  attempts_left?: number;
  retry_seconds?: number;
};

// Fonction SQL absente (migration 0037 pas encore lancée).
export const isMissingFunction = (message: string | undefined | null) =>
  /section_pin|section_unlock|schema cache|find the function/i.test(message ?? "");
