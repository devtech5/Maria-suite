"use server";

import { revalidatePath } from "next/cache";

import { jourLocal } from "@/modules/presences/calcul";

import { accesBilan } from "./acces";
import { enregistrerReferencePour } from "./bilan";
import { lireSaisies, type Saisies } from "./regles";

/** Enregistre les chiffres d'un exercice que l'application ne porte pas en entier. */
export async function enregistrerReference(exercice: number, champs: Record<string, string>, source: string): Promise<{ ok: boolean; message: string }> {
  const { session, saisir } = await accesBilan();
  if (!saisir) return { ok: false, message: "Votre rôle ne permet pas de saisir ces chiffres." };
  let valeurs: Saisies;
  try {
    valeurs = lireSaisies((cle) => champs?.[cle]);
  } catch (erreur) {
    return { ok: false, message: (erreur as Error).message };
  }
  try {
    await enregistrerReferencePour(session.organizationId, session.userId, exercice, valeurs, String(source ?? ""), jourLocal(new Date()));
  } catch (erreur) {
    console.error("Bilan général : chiffres de référence non enregistrés", erreur);
    return { ok: false, message: "Les chiffres n'ont pas été enregistrés. Réessayez." };
  }
  revalidatePath("/bilan", "layout");
  return { ok: true, message: `Chiffres ${exercice} enregistrés : le bilan s'y compare.` };
}
