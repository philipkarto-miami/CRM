import { cookies } from "next/headers";
import { UNLOCK_COOKIE } from "@/lib/access";

// Cookie de session : pas de durée, il disparaît à la fermeture du navigateur.
export function setUnlockCookie(token: string) {
  cookies().set(UNLOCK_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}
