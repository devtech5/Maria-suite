"use server";

import { revalidatePath } from "next/cache";

import { exigerEntreprise } from "@/lib/auth/dal";
import { refusDroit } from "@/lib/droits/garde";
import { montantSaisi } from "@/lib/saisie-montant";
import { fixerPlafondsPour } from "@/modules/tresorerie/plafonds";

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Fixe les pouvoirs de dépense des rôles. Réservé au propriétaire : un rôle plafonné ne lève pas son propre plafond. */
export async function fixerPlafonds(saisie: Record<string, string>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("organisation.membre.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  if (!session.estProprietaire) return { ok: false, message: "Seul le propriétaire de l'entreprise fixe les pouvoirs de dépense." };
  const plafonds = new Map<string, number | null>();
  for (const [roleId, texte] of Object.entries(saisie)) {
    if (!UUID.test(roleId)) return { ok: false, message: "Rôle introuvable." };
    const montant = montantSaisi(String(texte));
    if (Number.isNaN(montant)) return { ok: false, message: "Écrivez les plafonds en francs entiers, sans lettre ni virgule." };
    plafonds.set(roleId, montant);
  }
  try {
    await fixerPlafondsPour(session.organizationId, session.userId, plafonds);
  } catch (erreur) {
    console.error("Plafonds d'approbation non enregistrés", erreur);
    return { ok: false, message: "Les plafonds n'ont pas été enregistrés. Réessayez." };
  }
  revalidatePath("/membres/roles");
  return { ok: true, message: "Pouvoirs de dépense enregistrés." };
}
