"use server";

import { revalidatePath } from "next/cache";

import { accesBudgets } from "./acces";
import { agirSurBudgetPour, creerBudgetPour, enregistrerLignesPour, supprimerBudgetPour } from "./budgets";
import { rattacherDepensePour } from "./depenses";
import { ACTIONS_BUDGET, actionConnue, lireLignesBudget } from "./regles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Resultat = { ok: true; message: string; id?: string; version?: number } | { ok: false; message: string };
type Reussite = { message: string; id?: string; version?: number };

async function operer(id: string, travail: (a: Awaited<ReturnType<typeof accesBudgets>>) => Promise<Reussite>): Promise<Resultat> {
  // Les droits se vérifient dans chaque opération, sur l'acteur : le geste dépend de l'étape du budget.
  const acces = await accesBudgets();
  if (!acces.consulter || !UUID.test(id)) return { ok: false, message: "Budget introuvable." };
  try {
    const r = await travail(acces);
    revalidatePath("/budgets", "layout");
    return { ok: true, ...r };
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : "";
    const lisible = message && !message.startsWith("Failed query") && message.length < 240;
    if (!lisible) console.error("Budgets : opération refusée", erreur);
    return { ok: false, message: lisible ? message : "L'opération n'a pas abouti. Réessayez." };
  }
}

export async function creerBudget(serviceId: string, exercice: number): Promise<Resultat> {
  return operer(serviceId, async ({ session, acteur }) => ({ message: "Budget ouvert.", id: await creerBudgetPour(session.organizationId, acteur, { serviceId, exercice }) }));
}

export async function enregistrerBudget(id: string, version: number, lignes: unknown, note: string): Promise<Resultat> {
  return operer(id, async ({ session, acteur }) => ({
    message: "Budget enregistré.",
    version: await enregistrerLignesPour(session.organizationId, acteur, id, version, { lignes: lireLignesBudget(lignes), note: String(note ?? "") }),
  }));
}

export async function agirSurBudget(id: string, version: number, action: string, commentaire: string | null): Promise<Resultat> {
  return operer(id, async ({ session, acteur }) => {
    if (!actionConnue(action)) throw new Error("Opération inconnue.");
    await agirSurBudgetPour(session.organizationId, acteur, id, version, action, commentaire);
    return { message: `${ACTIONS_BUDGET[action]}.` };
  });
}

export async function supprimerBudget(id: string, version: number): Promise<Resultat> {
  return operer(id, async ({ session, acteur }) => {
    await supprimerBudgetPour(session.organizationId, acteur, id, version);
    return { message: "Brouillon supprimé." };
  });
}

export async function rattacherDepense(source: string, sourceId: string, exercice: number, serviceId: string, poste: string): Promise<Resultat> {
  return operer(sourceId, async ({ session, acteur }) => {
    if (!acteur.comptabilite) throw new Error("Seule la comptabilité change le département d'une dépense.");
    if (serviceId && !UUID.test(serviceId)) throw new Error("Département introuvable.");
    if (!Number.isInteger(exercice) || exercice < 2020 || exercice > 2100) throw new Error("Exercice invalide.");
    const r = await rattacherDepensePour(session.organizationId, session.userId, { source, sourceId, exercice, serviceId: serviceId || null, poste });
    return { message: r.departement ? `${r.piece} : ${r.departement}.` : `${r.piece} : hors budget.` };
  });
}
