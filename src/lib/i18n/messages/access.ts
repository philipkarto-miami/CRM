// Code d'accès aux sections protégées : [francais (cle), anglais, espagnol].
import type { Row } from "./types";

export const ACCESS: Row[] = [
  ["Code d'accès", "Access code", "Código de acceso"],
  ["Verrouiller", "Lock", "Bloquear"],
  ["Accès protégé", "Protected access", "Acceso protegido"],
  ["Cette section est protégée : catalogue produits, commandes, fournisseurs et clients Pro.", "This section is protected: product catalog, orders, suppliers and Pro customers.", "Esta sección está protegida: catálogo de productos, pedidos, proveedores y clientes Pro."],
  ["Code", "Code", "Código"],
  ["Déverrouiller", "Unlock", "Desbloquear"],
  ["Code incorrect.", "Incorrect code.", "Código incorrecto."],
  ["Code incorrect. Il reste {n} essai(s).", "Incorrect code. {n} attempt(s) left.", "Código incorrecto. Quedan {n} intento(s)."],
  ["Trop d'essais. Réessaie dans {m} min.", "Too many attempts. Try again in {m} min.", "Demasiados intentos. Vuelve a intentarlo en {m} min."],
  ["La migration 0037_code_acces_sections.sql n'est pas encore appliquée dans Supabase : lance-la dans l'éditeur SQL, puis réessaie.", "Migration 0037_code_acces_sections.sql has not been applied in Supabase yet: run it in the SQL editor, then try again.", "La migración 0037_code_acces_sections.sql aún no se ha aplicado en Supabase: ejecútala en el editor SQL y vuelve a intentarlo."],
  ["Impossible de vérifier le code, réessaie dans un instant.", "Couldn't check the code, try again in a moment.", "No se pudo comprobar el código, vuelve a intentarlo en un momento."],
  ["Code actuel incorrect.", "Current code is incorrect.", "El código actual es incorrecto."],
  ["Code actuel incorrect. Il reste {n} essai(s).", "Current code is incorrect. {n} attempt(s) left.", "El código actual es incorrecto. Quedan {n} intento(s)."],
  ["Le nouveau code doit contenir de 4 à 8 chiffres.", "The new code must be 4 to 8 digits.", "El nuevo código debe tener de 4 a 8 dígitos."],
  ["Les deux nouveaux codes ne sont pas identiques.", "The two new codes don't match.", "Los dos códigos nuevos no coinciden."],
  ["Impossible de modifier le code, réessaie dans un instant.", "Couldn't change the code, try again in a moment.", "No se pudo cambiar el código, vuelve a intentarlo en un momento."],
  ["Ce code protège le catalogue produits, les commandes, les fournisseurs et les clients Pro, pour tout le monde, administrateurs compris. Le déverrouillage dure jusqu'à la fermeture du navigateur. Changer le code reverrouille les autres appareils.", "This code protects the product catalog, orders, suppliers and Pro customers, for everyone, admins included. Unlocking lasts until the browser is closed. Changing the code locks the other devices again.", "Este código protege el catálogo de productos, los pedidos, los proveedores y los clientes Pro, para todos, administradores incluidos. El desbloqueo dura hasta que se cierra el navegador. Cambiar el código vuelve a bloquear los demás dispositivos."],
  ["Code actuel", "Current code", "Código actual"],
  ["Nouveau code (4 à 8 chiffres)", "New code (4 to 8 digits)", "Código nuevo (4 a 8 dígitos)"],
  ["Confirmer le nouveau code", "Confirm the new code", "Confirmar el código nuevo"],
  ["Changer le code", "Change the code", "Cambiar el código"],
  ["Code d'accès modifié", "Access code changed", "Código de acceso cambiado"],
];
