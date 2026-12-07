// Réglages > Couleurs des anciens codes : [francais (cle), anglais, espagnol].
import type { Row } from "./types";

export const LEGACY_COLORS: Row[] = [
  ["Couleurs des anciens codes", "Colors of the old codes", "Colores de los códigos antiguos"],
  ["Choisis la vraie couleur sous chaque photo. Seule la couleur est enregistrée : les codes PK et les acronymes ne sont jamais modifiés, et aucun nouveau code n'est créé. Les fiches où tu ne choisis rien restent comme elles sont.", "Pick the real color under each photo. Only the color is saved: PK codes and acronyms are never changed, and no new code is created. Designs where you pick nothing stay as they are.", "Elige el color real bajo cada foto. Solo se guarda el color: los códigos PK y los acrónimos nunca se modifican y no se crea ningún código nuevo. Las fichas donde no eliges nada se quedan como están."],
  ["Aucune fiche avec photo n'attend de couleur.", "No design with a photo is waiting for a color.", "Ninguna ficha con foto está esperando un color."],
  ["{n} fiche(s) avec photo sans couleur", "{n} design(s) with a photo and no color", "{n} ficha(s) con foto y sin color"],
  ["{n} code(s) sans couleur", "{n} code(s) without a color", "{n} código(s) sin color"],
  ["{n} autre(s) fiche(s) sans couleur n'ont pas de photo et ne sont pas listées ici.", "{n} other design(s) without a color have no photo and are not listed here.", "{n} ficha(s) más sin color no tienen foto y no aparecen aquí."],
  ["Enregistrer les couleurs choisies", "Save the chosen colors", "Guardar los colores elegidos"],
  ["Ne pas changer", "Leave unchanged", "No cambiar"],
  ["Aucune couleur choisie : rien n'a été enregistré.", "No color chosen: nothing was saved.", "Ningún color elegido: no se guardó nada."],
  ["La migration 0038_couleurs_anciens_codes.sql n'est pas encore appliquée dans Supabase : lance-la dans l'éditeur SQL, puis réessaie.", "Migration 0038_couleurs_anciens_codes.sql has not been applied in Supabase yet: run it in the SQL editor, then try again.", "La migración 0038_couleurs_anciens_codes.sql aún no se ha aplicado en Supabase: ejecútala en el editor SQL y vuelve a intentarlo."],
  ["{n} code(s) mis à jour dans {m} fiche(s). Les codes PK n'ont pas changé.", "{n} code(s) updated in {m} design(s). The PK codes did not change.", "{n} código(s) actualizado(s) en {m} ficha(s). Los códigos PK no han cambiado."],
  ["Beige", "Beige", "Beige"],
  ["Rainbow", "Rainbow", "Arcoíris"],
];
