"use server";

import { revalidatePath } from "next/cache";

import { jourLocal } from "@/modules/presences/calcul";

import { deciderAccesPour, sessionBilan } from "./acces";
import { enregistrerReferencePour } from "./bilan";
import { lireSaisies, type Saisies } from "./regles";

/** Enregistre les chiffres d'un exercice que l'application ne porte pas en entier. */
export async function enregistrerReference(exercice: number, champs: Record<string, string>, source: string): Promise<{ ok: boolean; message: string }> {
  const { session, saisir } = await sessionBilan();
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

/** La PDG ouvre ou ferme le bilan à un compte. */
export async function deciderAcces(userId: string, ouvert: boolean): Promise<{ ok: boolean; message: string }> {
  const { session, regler } = await sessionBilan();
  if (!regler) return { ok: false, message: "Seule la PDG ouvre ou ferme l'accès au bilan." };
  try {
    const nom = await deciderAccesPour(session.organizationId, session.userId, userId, ouvert === true);
    revalidatePath("/bilan", "layout");
    return { ok: true, message: ouvert ? `${nom} voit maintenant le bilan.` : `${nom} ne voit plus le bilan.` };
  } catch (erreur) {
    return { ok: false, message: (erreur as Error).message };
  }
}
