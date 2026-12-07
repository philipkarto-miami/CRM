import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { UNLOCK_COOKIE, isMissingFunction, isProtectedPath, isUuid } from "@/lib/access";

type CookieToSet = { name: string; value: string; options?: Record<string, unknown> };

const DB_UNAVAILABLE = "Connexion a la base de donnees indisponible, reessaie dans une minute.";

// Rend la main apres `ms` quoi qu'il arrive. Le client Supabase reessaie lui-meme
// les appels reseau pendant ~30 s quand un jeton doit etre rafraichi : sans cette
// limite, un Supabase injoignable (projet en pause, panne) laissait le middleware
// attendre jusqu'a la coupure Vercel (ecran 504 MIDDLEWARE_INVOCATION_TIMEOUT).
function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("deadline")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

// Cookie de session Supabase present ? (sb-<projet>-auth-token, eventuellement
// en morceaux .0 / .1). Sans lui, personne n'est connecte : inutile d'appeler
// Supabase pour le savoir.
function hasAuthCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));
}

// Rafraichit la session Supabase a chaque requete et protege les routes
// de l'application (tout sauf /login est reserve aux utilisateurs connectes).
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: {
        // Un Supabase lent a repondre (ex: sortie de pause du projet gratuit)
        // ne doit pas faire attendre le middleware jusqu'a la coupure Vercel
        // (25s, ecran 504 brut pour le visiteur) : on abandonne chaque appel apres
        // 5s ; withDeadline() borne en plus l'ensemble (reessais compris).
        fetch: (url: RequestInfo | URL, options?: RequestInit) =>
          fetch(url, { ...options, signal: AbortSignal.timeout(5000) }),
      },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options as never)
          );
        },
      },
    }
  );

  const isLoginRoute = request.nextUrl.pathname.startsWith("/login");

  // Base injoignable / trop lente : on n'attend pas la coupure Vercel. Sur /login
  // la page s'affiche quand meme (la connexion dira clairement ce qui se passe) ;
  // ailleurs on renvoie vers /login avec un message.
  const unavailable = () => {
    if (isLoginRoute) return supabaseResponse;
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("error", DB_UNAVAILABLE);
    return NextResponse.redirect(url);
  };

  let user = null;
  if (hasAuthCookie(request)) {
    try {
      const { data, error } = await withDeadline(supabase.auth.getUser(), 6000);
      if (error && (error.name === "AuthRetryableFetchError" || /fetch|network|timeout|abort/i.test(error.message))) {
        return unavailable();
      }
      user = data.user;
    } catch {
      return unavailable();
    }
  }

  if (!user && !isLoginRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && isLoginRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  // Sections protegees par le code d'acces (catalogue, commandes, fournisseurs,
  // clients Pro) : le jeton du cookie doit etre valable pour CET utilisateur.
  // Les actions serveur de ces pages passent aussi par ici (meme URL).
  if (user && isProtectedPath(request.nextUrl.pathname)) {
    const token = request.cookies.get(UNLOCK_COOKIE)?.value;
    let unlocked = false;
    let migrationMissing = false;
    if (isUuid(token)) {
      try {
        const { data, error } = await withDeadline(Promise.resolve(supabase.rpc("section_unlock_valid", { p_token: token })), 6000);
        if (error && /fetch|network|timeout|abort/i.test(error.message)) return unavailable();
        // Autre erreur (ex: migration 0037 absente) : on reste verrouille, la page
        // de saisie explique quoi faire.
        unlocked = !error && data === true;
        migrationMissing = !!error && isMissingFunction(error.message);
      } catch {
        return unavailable();
      }
    }
    if (!unlocked) {
      const url = request.nextUrl.clone();
      url.pathname = "/unlock";
      url.search = "";
      url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
      if (migrationMissing) url.searchParams.set("e", "migration");
      // 303 : une action serveur (POST) ne doit pas etre rejouee sur /unlock.
      const response = NextResponse.redirect(url, request.method === "GET" ? 307 : 303);
      // Conserve les cookies de session Supabase eventuellement rafraichis.
      supabaseResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
      if (token) response.cookies.delete(UNLOCK_COOKIE);
      return response;
    }
  }

  return supabaseResponse;
}
