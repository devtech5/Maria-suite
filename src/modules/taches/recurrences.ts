import "server-only";

import { after } from "next/server";
import { and, asc, eq, isNull, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs, employees, memberships, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { moduleOuvert } from "@/lib/modules/garde";
import type { Transaction } from "@/lib/sequences";
import { notifier } from "@/modules/communication/notifications";
import { aujourdhuiPour } from "@/modules/reglement/requetes";

import type { Acteur, Priorite } from "./calcul";
import { creerTacheDans } from "./creation";
import { ajouterJours, echeanceDepuis, echeanceSuivante, type Frequence } from "./recurrences-regles";
import { tachesRecurrentes } from "./schema";

/**
 * Tâches qui se répètent. Le modèle crée une tâche ordinaire à l'approche de
 * chaque échéance, depuis les rappels du serveur : personne n'a besoin
 * d'ouvrir l'application. Un serveur resté éteint ne rattrape pas les
 * échéances passées : dix tâches périmées d'un coup n'aident personne.
 */

export interface NouvelleRecurrence {
  titre: string;
  description?: string | null;
  priorite: Priorite;
  frequence: Frequence;
  premiereEcheance: string;
  finLe?: string | null;
  avanceJours: number;
  /** Collaborateur du Personnel. Nul : pour soi. */
  employeId?: string | null;
}

async function tracerDans(tx: Transaction, organizationId: string, userId: string, action: string, id: string, apres: Record<string, unknown>) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "tache_recurrente", entityId: id, after: apres });
}

async function employeActif(tx: Transaction, organizationId: string, id: string) {
  const [e] = await tx
    .select({ id: employees.id, userId: employees.userId })
    .from(employees)
    .where(and(eq(employees.id, id), eq(employees.organizationId, organizationId), eq(employees.actif, true), isNull(employees.deletedAt)));
  return e ?? null;
}

const membreActif = async (tx: Transaction, organizationId: string, userId: string) =>
  (await tx.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.organizationId, organizationId), eq(memberships.userId, userId), eq(memberships.status, "actif")))).length > 0;

export async function creerRecurrenceDans(tx: Transaction, organizationId: string, r: NouvelleRecurrence, acteur: Acteur, aujourdhui: string): Promise<{ id: string; prochaine: string }> {
  if (r.finLe && r.finLe < r.premiereEcheance) throw new Error("La fin ne peut pas précéder la première échéance.");
  let employeId: string | null = null;
  if (r.employeId) {
    const e = await employeActif(tx, organizationId, r.employeId);
    if (!e) throw new Error("Ce collaborateur ne figure pas, ou plus, au Personnel.");
    if (e.userId !== acteur.userId) {
      if (!acteur.attribue) throw new Error("Votre rôle ne permet pas d'attribuer une tâche à quelqu'un d'autre.");
      employeId = e.id;
    }
  }
  const prochaine = echeanceDepuis(r.premiereEcheance, r.frequence, aujourdhui);
  if (r.finLe && prochaine > r.finLe) throw new Error("Aucune échéance à venir avant la date de fin.");
  const id = newId();
  await tx.insert(tachesRecurrentes).values({
    id,
    organizationId,
    titre: r.titre.trim(),
    description: r.description?.trim() || null,
    priorite: r.priorite,
    frequence: r.frequence,
    premiereEcheance: r.premiereEcheance,
    prochaineEcheance: prochaine,
    finLe: r.finLe ?? null,
    avanceJours: r.avanceJours,
    assigneeEmployeId: employeId,
    confiee: employeId !== null,
    creeParUserId: acteur.userId,
  });
  await tracerDans(tx, organizationId, acteur.userId, "tache_recurrente.creer", id, { titre: r.titre, frequence: r.frequence, prochaine, employeId });
  return { id, prochaine };
}

/** Le modèle, verrouillé, s'il est à moi ou si je porte le droit d'attribuer. */
async function modele(tx: Transaction, organizationId: string, id: string, acteur: Acteur) {
  const [m] = await tx
    .select()
    .from(tachesRecurrentes)
    .where(and(eq(tachesRecurrentes.id, id), eq(tachesRecurrentes.organizationId, organizationId), isNull(tachesRecurrentes.deletedAt)))
    .for("update");
  if (!m || (m.creeParUserId !== acteur.userId && !acteur.attribue)) throw new Error("Tâche répétée introuvable.");
  return m;
}

export async function basculerRecurrenceDans(tx: Transaction, organizationId: string, id: string, actif: boolean, acteur: Acteur, aujourdhui: string): Promise<{ titre: string; prochaine: string }> {
  const m = await modele(tx, organizationId, id, acteur);
  let prochaine = m.prochaineEcheance;
  if (actif) {
    if (m.confiee && !(m.assigneeEmployeId && (await employeActif(tx, organizationId, m.assigneeEmployeId)))) throw new Error("La personne à qui elle était confiée n'est plus au Personnel : créez-en une autre.");
    if (prochaine < aujourdhui) prochaine = echeanceDepuis(m.premiereEcheance, m.frequence as Frequence, aujourdhui);
    if (m.finLe && prochaine > m.finLe) throw new Error("Sa date de fin est passée : créez-en une autre.");
  }
  await tx
    .update(tachesRecurrentes)
    .set({ actif, prochaineEcheance: prochaine, motifArret: null, updatedAt: new Date(), version: sql`${tachesRecurrentes.version} + 1` })
    .where(eq(tachesRecurrentes.id, id));
  await tracerDans(tx, organizationId, acteur.userId, actif ? "tache_recurrente.reprendre" : "tache_recurrente.suspendre", id, { titre: m.titre, prochaine });
  return { titre: m.titre, prochaine };
}

/** Retire le modèle ; les tâches déjà créées restent. */
export async function supprimerRecurrenceDans(tx: Transaction, organizationId: string, id: string, acteur: Acteur): Promise<{ titre: string }> {
  const m = await modele(tx, organizationId, id, acteur);
  await tx.update(tachesRecurrentes).set({ deletedAt: new Date(), actif: false, updatedAt: new Date() }).where(eq(tachesRecurrentes.id, id));
  await tracerDans(tx, organizationId, acteur.userId, "tache_recurrente.supprimer", id, { titre: m.titre });
  return { titre: m.titre };
}

export interface RecurrenceVue {
  id: string;
  titre: string;
  frequence: Frequence;
  priorite: Priorite;
  prochaineEcheance: string;
  finLe: string | null;
  avanceJours: number;
  assignee: string;
  createur: string;
  actif: boolean;
  motifArret: string | null;
}

/** Les miennes ; toutes pour qui attribue. */
export async function listerRecurrences(organizationId: string, acteur: Acteur): Promise<RecurrenceVue[]> {
  const lignes = await db
    .select({ r: tachesRecurrentes, employe: employees.nom, createur: users.fullName })
    .from(tachesRecurrentes)
    .leftJoin(employees, eq(employees.id, tachesRecurrentes.assigneeEmployeId))
    .leftJoin(users, eq(users.id, tachesRecurrentes.creeParUserId))
    .where(
      and(
        eq(tachesRecurrentes.organizationId, organizationId),
        isNull(tachesRecurrentes.deletedAt),
        acteur.attribue ? undefined : or(eq(tachesRecurrentes.creeParUserId, acteur.userId), eq(employees.userId, acteur.userId)),
      ),
    )
    .orderBy(sql`${tachesRecurrentes.actif} desc`, asc(tachesRecurrentes.prochaineEcheance), asc(tachesRecurrentes.titre))
    .limit(300);
  return lignes.map(({ r, employe, createur }) => ({
    id: r.id,
    titre: r.titre,
    frequence: r.frequence as Frequence,
    priorite: r.priorite,
    prochaineEcheance: r.prochaineEcheance,
    finLe: r.finLe,
    avanceJours: r.avanceJours,
    assignee: r.confiee ? (employe ?? "Collaborateur retiré") : (createur ?? "Son auteur"),
    createur: createur ?? "",
    actif: r.actif,
    motifArret: r.motifArret,
  }));
}

/** Crée les tâches dont l'échéance approche. Rend leur nombre. */
export async function creerTachesDuesPour(organizationId: string, maintenant = new Date()): Promise<number> {
  const aujourdhui = await aujourdhuiPour(organizationId, maintenant);
  const dues = await db
    .select({ id: tachesRecurrentes.id })
    .from(tachesRecurrentes)
    .where(
      and(
        eq(tachesRecurrentes.organizationId, organizationId),
        eq(tachesRecurrentes.actif, true),
        isNull(tachesRecurrentes.deletedAt),
        sql`${tachesRecurrentes.prochaineEcheance} - ${tachesRecurrentes.avanceJours} <= ${aujourdhui}::date`,
      ),
    );
  let creees = 0;
  for (const { id } of dues) {
    // Une transaction par modèle : un modèle en échec n'empêche pas les autres.
    try {
      const avis = await db.transaction((tx) => avancerDans(tx, organizationId, id, aujourdhui));
      if (!avis) continue;
      creees += avis.creees;
      for (const n of avis.notifications) await notifier(organizationId, [n.pour], { categorie: "tache", titre: n.titre, corps: n.corps, lien: n.lien });
    } catch (erreur) {
      console.error("Tâche répétée", id, erreur);
    }
  }
  return creees;
}

type Avis = { creees: number; notifications: { pour: string; titre: string; corps: string; lien: string }[] };

async function avancerDans(tx: Transaction, organizationId: string, id: string, aujourdhui: string): Promise<Avis | null> {
  // `skip locked` : un autre processus s'en occupe déjà.
  const [m] = await tx.select().from(tachesRecurrentes).where(eq(tachesRecurrentes.id, id)).for("update", { skipLocked: true });
  if (!m || !m.actif || m.deletedAt) return null;
  const frequence = m.frequence as Frequence;
  const avis: Avis = { creees: 0, notifications: [] };

  const arreter = async (motif: string) => {
    await tx.update(tachesRecurrentes).set({ actif: false, motifArret: motif, updatedAt: new Date() }).where(eq(tachesRecurrentes.id, id));
    await tracerDans(tx, organizationId, m.creeParUserId, "tache_recurrente.arreter", id, { titre: m.titre, motif });
    const proprietaires = await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.organizationId, organizationId), eq(memberships.isOwner, true)));
    for (const pour of new Set([m.creeParUserId, ...proprietaires.map((p) => p.id)])) {
      avis.notifications.push({ pour, titre: `Tâche répétée arrêtée : ${m.titre}`, corps: motif, lien: "/taches/recurrentes" });
    }
    return avis;
  };
  const employe = m.confiee && m.assigneeEmployeId ? await employeActif(tx, organizationId, m.assigneeEmployeId) : null;
  if (m.confiee && !employe) return arreter("La personne à qui elle était confiée n'est plus au Personnel.");
  if (!(await membreActif(tx, organizationId, m.creeParUserId))) return arreter("Son auteur n'a plus accès à l'application.");

  let echeance = m.prochaineEcheance < aujourdhui ? echeanceDepuis(m.premiereEcheance, frequence, aujourdhui) : m.prochaineEcheance;
  // Une avance plus longue que la fréquence crée plusieurs tâches d'un coup : chacune a son échéance.
  while ((!m.finLe || echeance <= m.finLe) && ajouterJours(echeance, -m.avanceJours) <= aujourdhui) {
    const t = await creerTacheDans(
      tx,
      organizationId,
      { titre: m.titre, description: m.description, priorite: m.priorite, echeance, executant: employe ? { employeId: employe.id } : null, recurrenceId: m.id },
      // Le droit d'attribuer a été vérifié à la création du modèle.
      { userId: m.creeParUserId, attribue: true },
    );
    avis.creees++;
    avis.notifications.push({ pour: t.assigneeUserId, titre: `Tâche ${t.numero} : ${m.titre}`, corps: `À faire avant le ${echeance.split("-").reverse().join("/")}.`, lien: "/taches" });
    echeance = echeanceSuivante(m.premiereEcheance, frequence, echeance);
  }
  const finie = m.finLe !== null && echeance > m.finLe;
  await tx
    .update(tachesRecurrentes)
    .set({ prochaineEcheance: echeance, actif: !finie, motifArret: finie ? "Date de fin atteinte." : null, updatedAt: new Date() })
    .where(eq(tachesRecurrentes.id, id));
  return avis;
}

const PAS_MS = 10 * 60_000;
const verifiees = new Map<string, number>();

/** Après la réponse, au plus une vérification toutes les dix minutes et par processus. */
export function creerTachesDuesApresReponse(organizationId: string | null): void {
  if (!organizationId || !moduleOuvert("taches")) return;
  const maintenant = Date.now();
  if (maintenant - (verifiees.get(organizationId) ?? 0) < PAS_MS) return;
  verifiees.set(organizationId, maintenant);
  after(() =>
    creerTachesDuesPour(organizationId).catch((erreur) => {
      console.error("Tâches répétées", erreur);
    }),
  );
}
