import "server-only";

import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { fmt } from "@/lib/format";
import { newId } from "@/lib/ids";
import { symboleCourt } from "@/lib/reglages";
import { prochainNumero } from "@/lib/sequences";
import { notifier, notifierDetenteurs } from "@/modules/communication/notifications";
import { employees, services } from "@/modules/personnes/schema";

import {
  MOTIF_OBLIGATOIRE,
  gestesBudget,
  preparePour,
  statutApres,
  totalLignes,
  voitBudget,
  voitTousLesBudgets,
  type ActeurBudget,
  type ActionBudget,
  type LigneBudget,
} from "./regles";
import { budgetsDepartement, etapesBudget } from "./schema";

export type BudgetDepartement = typeof budgetsDepartement.$inferSelect;

/** Département de la fiche au Personnel liée au compte ; nul sans fiche ou sans service. */
export async function departementDuCompte(organizationId: string, userId: string): Promise<{ id: string; libelle: string } | null> {
  const [s] = await db
    .select({ id: services.id, libelle: services.libelle })
    .from(employees)
    .innerJoin(services, and(eq(services.organizationId, employees.organizationId), eq(services.libelle, employees.service)))
    .where(and(eq(employees.organizationId, organizationId), eq(employees.userId, userId), isNull(employees.deletedAt)))
    .orderBy(desc(employees.debut))
    .limit(1);
  return s ?? null;
}

export async function departements(organizationId: string): Promise<{ id: string; libelle: string }[]> {
  return db
    .select({ id: services.id, libelle: services.libelle })
    .from(services)
    .where(and(eq(services.organizationId, organizationId), eq(services.actif, true), isNull(services.deletedAt)))
    .orderBy(asc(services.ordre), asc(services.libelle));
}

const vivant = (organizationId: string) => and(eq(budgetsDepartement.organizationId, organizationId), isNull(budgetsDepartement.deletedAt));

/** Les budgets de l'exercice que la personne peut voir. */
export async function budgetsDe(organizationId: string, acteur: ActeurBudget, exercice: number): Promise<BudgetDepartement[]> {
  if (!voitTousLesBudgets(acteur) && !acteur.serviceId) return [];
  return db
    .select()
    .from(budgetsDepartement)
    .where(and(vivant(organizationId), eq(budgetsDepartement.exercice, exercice), voitTousLesBudgets(acteur) ? undefined : eq(budgetsDepartement.serviceId, acteur.serviceId!)))
    .orderBy(asc(budgetsDepartement.departement), desc(budgetsDepartement.createdAt));
}

export interface EtapeVue {
  id: string;
  action: ActionBudget;
  nom: string;
  le: Date;
  total: number;
  commentaire: string | null;
}

/** Le budget et l'histoire de son circuit ; nul s'il n'existe pas ou ne regarde pas la personne. */
export async function budgetPour(organizationId: string, acteur: ActeurBudget, id: string): Promise<{ budget: BudgetDepartement; etapes: EtapeVue[] } | null> {
  const [budget] = await db.select().from(budgetsDepartement).where(and(vivant(organizationId), eq(budgetsDepartement.id, id)));
  if (!budget || !voitBudget(acteur, budget.serviceId)) return null;
  const etapes = await db.select().from(etapesBudget).where(and(eq(etapesBudget.organizationId, organizationId), eq(etapesBudget.budgetId, id))).orderBy(asc(etapesBudget.createdAt), asc(etapesBudget.id));
  const ids = [...new Set(etapes.map((e) => e.userId))];
  const noms = new Map(ids.length === 0 ? [] : (await db.select({ id: users.id, nom: users.fullName }).from(users).where(inArray(users.id, ids))).map((u) => [u.id, u.nom]));
  return { budget, etapes: etapes.map((e) => ({ id: e.id, action: e.action, nom: noms.get(e.userId) ?? "Compte supprimé", le: e.createdAt, total: e.total, commentaire: e.commentaire })) };
}

/** Ouvre le budget d'un département ; s'il en a déjà un pour l'exercice, rend celui-là. */
export async function creerBudgetPour(organizationId: string, acteur: ActeurBudget, saisie: { serviceId: string; exercice: number }): Promise<string> {
  const { serviceId, exercice } = saisie;
  if (!preparePour(acteur, serviceId)) throw new Error("Vous ne préparez que le budget de votre département.");
  if (!Number.isInteger(exercice) || exercice < 2020 || exercice > 2100) throw new Error("Exercice invalide.");
  const [service] = await db.select({ libelle: services.libelle }).from(services).where(and(eq(services.id, serviceId), eq(services.organizationId, organizationId), eq(services.actif, true), isNull(services.deletedAt)));
  if (!service) throw new Error("Département introuvable.");
  const id = newId();
  const [cree] = await db
    .insert(budgetsDepartement)
    .values({ id, organizationId, serviceId, departement: service.libelle, exercice, lignes: [], total: 0, prepareParUserId: acteur.userId })
    .onConflictDoNothing()
    .returning({ id: budgetsDepartement.id });
  if (cree) {
    await tracerPour(organizationId, acteur.userId, { action: "budget.creer", entite: "budget", entiteId: id, apres: { departement: service.libelle, exercice } });
    return id;
  }
  const [existant] = await db
    .select({ id: budgetsDepartement.id })
    .from(budgetsDepartement)
    .where(and(vivant(organizationId), eq(budgetsDepartement.serviceId, serviceId), eq(budgetsDepartement.exercice, exercice), sql`${budgetsDepartement.statut} <> 'rejete'`));
  if (!existant) throw new Error("Le budget n'a pas pu s'ouvrir. Réessayez.");
  return existant.id;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Verrouille le budget et refuse une version dépassée : on ne valide que ce qu'on a lu. */
async function verrouiller(tx: Tx, organizationId: string, acteur: ActeurBudget, id: string, version: number): Promise<BudgetDepartement> {
  const [b] = await tx.select().from(budgetsDepartement).where(and(vivant(organizationId), eq(budgetsDepartement.id, id))).for("update");
  if (!b || !voitBudget(acteur, b.serviceId)) throw new Error("Budget introuvable.");
  if (b.version !== version) throw new Error("Ce budget a changé entre-temps. Rechargez la page avant de continuer.");
  return b;
}

/** Enregistre les lignes ; l'état du circuit ne bouge pas. Rend la nouvelle version. */
export async function enregistrerLignesPour(organizationId: string, acteur: ActeurBudget, id: string, version: number, saisie: { lignes: LigneBudget[]; note: string | null }): Promise<number> {
  const total = totalLignes(saisie.lignes);
  if (!Number.isSafeInteger(total)) throw new Error("Total trop élevé.");
  const avant = await db.transaction(async (tx) => {
    const b = await verrouiller(tx, organizationId, acteur, id, version);
    if (!gestesBudget(b, acteur).modifier) throw new Error("Ce budget ne se modifie plus à cette étape.");
    await tx
      .update(budgetsDepartement)
      .set({ lignes: saisie.lignes, total, note: saisie.note?.trim().slice(0, 2000) || null, updatedAt: new Date(), version: version + 1 })
      .where(eq(budgetsDepartement.id, id));
    return b.total;
  });
  await tracerPour(organizationId, acteur.userId, { action: "budget.modifier", entite: "budget", entiteId: id, avant: { total: avant }, apres: { total, lignes: saisie.lignes.length } });
  return version + 1;
}

/** Fait avancer (ou reculer) le budget dans son circuit, et prévient qui prend la suite. */
export async function agirSurBudgetPour(organizationId: string, acteur: ActeurBudget, id: string, version: number, action: ActionBudget, commentaire: string | null): Promise<void> {
  const mot = commentaire?.trim().slice(0, 1000) || null;
  if (MOTIF_OBLIGATOIRE.has(action) && (mot?.length ?? 0) < 3) throw new Error("Indiquez le motif : le département doit savoir quoi corriger.");
  const { b, numero } = await db.transaction(async (tx) => {
    const lu = await verrouiller(tx, organizationId, acteur, id, version);
    if (!gestesBudget(lu, acteur).actions.includes(action)) throw new Error("Cette opération ne vous est pas ouverte à cette étape.");
    if (action === "soumettre" && lu.lignes.length === 0) throw new Error("Ajoutez au moins une ligne avant de soumettre.");
    const maintenant = new Date();
    const attribue =
      lu.numero ?? (await prochainNumero(tx, organizationId, { cle: "budget_departement", prefix: `BUD-${lu.exercice}-`, padding: 5, periode: String(lu.exercice) }));
    const visa =
      action === "soumettre"
        ? { soumisParUserId: acteur.userId, soumisLe: maintenant, directionParUserId: null, directionLe: null, comptabiliteParUserId: null, comptabiliteLe: null }
        : action === "valider_direction"
          ? { directionParUserId: acteur.userId, directionLe: maintenant }
          : action === "valider_comptabilite"
            ? { comptabiliteParUserId: acteur.userId, comptabiliteLe: maintenant }
            : {};
    await tx
      .update(budgetsDepartement)
      .set({ ...visa, numero: attribue, statut: statutApres(action), motif: MOTIF_OBLIGATOIRE.has(action) ? mot : null, updatedAt: maintenant, version: version + 1 })
      .where(eq(budgetsDepartement.id, id));
    await tx.insert(etapesBudget).values({ id: newId(), organizationId, budgetId: id, action, userId: acteur.userId, total: lu.total, commentaire: mot, createdAt: maintenant });
    return { b: lu, numero: attribue };
  });
  await tracerPour(organizationId, acteur.userId, { action: `budget.${action}`, entite: "budget", entiteId: id, avant: { statut: b.statut }, apres: { numero, statut: statutApres(action), total: b.total, commentaire: mot } });

  const nom = `Budget ${b.exercice} · ${b.departement}`;
  const montant = `${numero} — ${fmt(b.total)} ${symboleCourt()}`;
  const lien = `/budgets/${id}`;
  const auDepartement = (titre: string, corps: string, ...aussi: (string | null)[]) =>
    notifier(organizationId, [b.prepareParUserId, b.soumisParUserId, ...aussi].filter((u): u is string => u !== null && u !== acteur.userId), { categorie: "budget", titre, corps, lien });
  if (action === "soumettre") {
    await notifierDetenteurs(organizationId, "budgets.direction.valider", { categorie: "budget", titre: `${nom} à valider`, corps: montant, lien }, acteur.userId);
  } else if (action === "valider_direction") {
    await notifierDetenteurs(organizationId, "budgets.comptabilite.valider", { categorie: "budget", titre: `${nom} à valider par la comptabilité`, corps: `${montant}, validé par la direction.`, lien }, acteur.userId);
    await auDepartement(`${nom} : validé par la direction`, "La comptabilité l'examine à son tour.");
  } else if (action === "valider_comptabilite") {
    await auDepartement(`${nom} : validé`, montant, b.directionParUserId);
  } else {
    const issue = action === "rejeter" ? "rejeté" : action === "rouvrir" ? "rouvert pour révision" : "à corriger";
    await auDepartement(`${nom} : ${issue}`, mot ?? "", b.directionParUserId);
  }
}

/** Retire un brouillon jamais soumis. */
export async function supprimerBudgetPour(organizationId: string, acteur: ActeurBudget, id: string, version: number): Promise<void> {
  await db.transaction(async (tx) => {
    const b = await verrouiller(tx, organizationId, acteur, id, version);
    if (!gestesBudget(b, acteur).supprimer) throw new Error("Seul un brouillon jamais soumis se supprime.");
    await tx.update(budgetsDepartement).set({ deletedAt: new Date(), updatedAt: new Date(), version: version + 1 }).where(eq(budgetsDepartement.id, id));
  });
  await tracerPour(organizationId, acteur.userId, { action: "budget.supprimer", entite: "budget", entiteId: id });
}
