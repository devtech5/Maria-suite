"use server";

import { revalidatePath } from "next/cache";

import { exigerEntreprise } from "@/lib/auth/dal";
import { refusDroit } from "@/lib/droits/garde";
import { montantSaisi } from "@/lib/saisie-montant";

import { enregistrerBudgetPour, imputerPour } from "./chantiers";
import { ORDRE_POSTES, type PosteCout } from "./chantiers-regles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Resultat = { ok: true; message: string } | { ok: false; message: string };

async function operer(travail: (ctx: { organizationId: string; userId: string }) => Promise<string>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("comptabilite.ecriture.enregistrer");
  if (refus) return { ok: false, message: refus.erreur };
  try {
    const message = await travail({ organizationId: session.organizationId, userId: session.userId });
    revalidatePath("/comptabilite/chantiers", "layout");
    return { ok: true, message };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible = message && !message.startsWith("Failed query") && message.length < 240;
    if (!lisible) console.error("Rentabilité des chantiers : opération refusée", erreur);
    return { ok: false, message: lisible ? message : "L'opération n'a pas abouti. Réessayez." };
  }
}

/** Impute une pièce à un chantier ; un chantier vide l'en retire. */
export async function imputer(source: string, sourceId: string, projetId: string, poste: string): Promise<Resultat> {
  return operer(async ({ organizationId, userId }) => {
    if (!UUID.test(sourceId) || (projetId !== "" && !UUID.test(projetId))) throw new Error("Pièce ou chantier introuvable.");
    const r = await imputerPour(organizationId, userId, { source, sourceId, projetId: projetId || null, poste: poste || null });
    return r.projet ? `${r.piece} imputée à ${r.projet}.` : `${r.piece} retirée du chantier.`;
  });
}

export async function enregistrerBudget(projetId: string, donnees: FormData): Promise<Resultat> {
  return operer(async ({ organizationId, userId }) => {
    if (!UUID.test(projetId)) throw new Error("Chantier introuvable.");
    const montants: Partial<Record<PosteCout, number>> = {};
    for (const poste of ORDRE_POSTES) montants[poste] = montantSaisi(String(donnees.get(poste) ?? "")) ?? 0;
    const total = await enregistrerBudgetPour(organizationId, userId, projetId, montants);
    return total > 0 ? "Budget prévisionnel enregistré." : "Budget prévisionnel effacé.";
  });
}
