import "server-only";

import { and, desc, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs, employees, organizations, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { prochainNumero, type Transaction } from "@/lib/sequences";

import { bilanDe, creditEnRetard, noteFinale, partTaches, type Bilan, type TacheEvaluee } from "./evaluations-regles";
import { evaluationsCollaborateurs } from "./schema";
import { fuseauEntreprise } from "@/lib/reglages";

/**
 * Évaluation des collaborateurs sur leurs tâches, côté base. Toute fonction
 * prend l'entreprise en premier argument et filtre dessus ; les actions
 * (`./evaluations-actions.ts`) vérifient les droits avant d'appeler.
 *
 * Une tâche entre dans l'évaluation d'un collaborateur quand :
 *   · elle lui est confiée (fiche du Personnel, ou son compte) ;
 *   · quelqu'un d'autre la lui a FIXÉE — une tâche qu'il s'est créée
 *     lui-même ne compte pas ;
 *   · son échéance tombe dans la période (sans échéance : sa création) ;
 *   · elle n'est pas annulée.
 */

type Base = Transaction | typeof db;

async function fuseauDe(organizationId: string, ex: Base = db): Promise<string> {
  const [o] = await ex.select({ fuseau: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId));
  return o?.fuseau || fuseauEntreprise();
}

/** Les tâches fixées de la période, par collaborateur. `employeeId` : celui-là seulement. */
export async function tachesFixees(organizationId: string, debut: string, fin: string, employeeId?: string, ex: Base = db): Promise<Map<string, TacheEvaluee[]>> {
  const fuseau = await fuseauDe(organizationId, ex);
  const lignes = await ex.execute<{
    employe_id: string;
    id: string;
    numero: string;
    titre: string;
    priorite: TacheEvaluee["priorite"];
    statut: TacheEvaluee["statut"];
    echeance: string | null;
    terminee_jour: string | null;
  }>(sql`
    select e.id as employe_id, t.id, t.numero, t.titre, t.priorite::text as priorite, t.statut::text as statut,
      t.echeance::text as echeance,
      ((t.terminee_le at time zone ${fuseau})::date)::text as terminee_jour
    from taches t
    join employees e on e.organization_id = t.organization_id and e.deleted_at is null
      and (t.assignee_employe_id = e.id
        or (t.assignee_employe_id is null and e.user_id is not null and t.assignee_user_id = e.user_id))
    where t.organization_id = ${organizationId}
      and t.deleted_at is null
      and t.statut <> 'annulee'
      and (e.user_id is null or t.cree_par_user_id <> e.user_id)
      and coalesce(t.echeance, (t.created_at at time zone ${fuseau})::date) between ${debut}::date and ${fin}::date
      ${employeeId ? sql`and e.id = ${employeeId}` : sql``}
    order by t.echeance nulls last, t.numero
  `);
  const parEmploye = new Map<string, TacheEvaluee[]>();
  for (const l of lignes) {
    const liste = parEmploye.get(l.employe_id) ?? [];
    liste.push({ id: l.id, numero: l.numero, titre: l.titre, priorite: l.priorite, statut: l.statut, echeance: l.echeance, termineeLe: l.terminee_jour });
    parEmploye.set(l.employe_id, liste);
  }
  return parEmploye;
}

export interface LigneClassement {
  employeeId: string;
  nom: string;
  poste: string | null;
  service: string | null;
  bilan: Bilan;
  /** L'évaluation déjà établie pour cette période exacte, s'il y en a une. */
  evaluation: { id: string; statut: string; noteFinale: number | null } | null;
}

/**
 * Le classement en direct de la période : chaque collaborateur à qui une
 * tâche a été fixée, avec son pourcentage et sa note des tâches, du meilleur
 * au moins bon.
 */
export async function classement(organizationId: string, debut: string, fin: string, aujourdhui: string): Promise<LigneClassement[]> {
  const [parEmploye, fiches, evaluations] = await Promise.all([
    tachesFixees(organizationId, debut, fin),
    db
      .select({ id: employees.id, nom: employees.nom, poste: employees.poste, service: employees.service })
      .from(employees)
      .where(and(eq(employees.organizationId, organizationId), isNull(employees.deletedAt))),
    db
      .select({ id: evaluationsCollaborateurs.id, employeeId: evaluationsCollaborateurs.employeeId, statut: evaluationsCollaborateurs.statut, noteFinale: evaluationsCollaborateurs.noteFinale })
      .from(evaluationsCollaborateurs)
      .where(
        and(
          eq(evaluationsCollaborateurs.organizationId, organizationId),
          eq(evaluationsCollaborateurs.periodeDebut, debut),
          eq(evaluationsCollaborateurs.periodeFin, fin),
          isNull(evaluationsCollaborateurs.deletedAt),
        ),
      ),
  ]);
  const evaluationDe = new Map(evaluations.map((e) => [e.employeeId, e]));
  const lignes: LigneClassement[] = [];
  for (const f of fiches) {
    const liste = parEmploye.get(f.id);
    if (!liste) continue;
    const ev = evaluationDe.get(f.id);
    lignes.push({ employeeId: f.id, nom: f.nom, poste: f.poste, service: f.service, bilan: bilanDe(liste, aujourdhui, fin), evaluation: ev ? { id: ev.id, statut: ev.statut, noteFinale: ev.noteFinale } : null });
  }
  return lignes.sort((a, b) => (b.bilan.noteTaches ?? -1) - (a.bilan.noteTaches ?? -1) || b.bilan.tauxRealisation - a.bilan.tauxRealisation || a.nom.localeCompare(b.nom, "fr"));
}

async function journaliser(tx: Transaction, organizationId: string, userId: string, action: string, id: string, apres: Record<string, unknown>, avant?: Record<string, unknown>) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "evaluation_collaborateur", entityId: id, before: avant ?? null, after: apres });
}

/** Les chiffres figés d'une évaluation, recalculés à partir des tâches. */
function chiffres(liste: TacheEvaluee[], aujourdhui: string, fin: string, appreciation: number | null) {
  const b = bilanDe(liste, aujourdhui, fin);
  return {
    calculeAu: aujourdhui,
    tachesDetail: liste,
    tachesComptees: b.comptees,
    tachesTerminees: b.terminees,
    tachesATemps: b.aTemps,
    tauxRealisation: b.tauxRealisation,
    tauxPonctualite: b.tauxPonctualite,
    noteTaches: b.noteTaches,
    noteFinale: noteFinale(b.noteTaches, appreciation),
    partTaches: partTaches(),
    creditRetard: creditEnRetard(),
  };
}

/**
 * Établit l'évaluation d'un collaborateur pour une période, en brouillon. Si
 * elle existe déjà pour la même période, la rend telle quelle : pas de
 * doublon.
 */
export async function etablirEvaluationDans(
  tx: Transaction,
  organizationId: string,
  saisie: { employeeId: string; debut: string; fin: string },
  userId: string,
  aujourdhui: string,
): Promise<{ id: string; numero: string; nouvelle: boolean }> {
  const [fiche] = await tx
    .select({ id: employees.id, userId: employees.userId })
    .from(employees)
    .where(and(eq(employees.organizationId, organizationId), eq(employees.id, saisie.employeeId), isNull(employees.deletedAt)));
  if (!fiche) throw new Error("Collaborateur introuvable.");

  const [existante] = await tx
    .select({ id: evaluationsCollaborateurs.id, numero: evaluationsCollaborateurs.numero })
    .from(evaluationsCollaborateurs)
    .where(
      and(
        eq(evaluationsCollaborateurs.organizationId, organizationId),
        eq(evaluationsCollaborateurs.employeeId, saisie.employeeId),
        eq(evaluationsCollaborateurs.periodeDebut, saisie.debut),
        eq(evaluationsCollaborateurs.periodeFin, saisie.fin),
        isNull(evaluationsCollaborateurs.deletedAt),
      ),
    );
  if (existante) return { ...existante, nouvelle: false };

  const liste = (await tachesFixees(organizationId, saisie.debut, saisie.fin, saisie.employeeId, tx)).get(saisie.employeeId) ?? [];
  const annee = aujourdhui.slice(0, 4);
  const numero = await prochainNumero(tx, organizationId, { cle: "evaluation_collaborateur", prefix: `EVA-${annee}-`, padding: 5, periode: annee });
  const id = newId();
  const valeurs = chiffres(liste, aujourdhui, saisie.fin, null);
  await tx.insert(evaluationsCollaborateurs).values({
    id,
    organizationId,
    numero,
    employeeId: saisie.employeeId,
    userId: fiche.userId,
    periodeDebut: saisie.debut,
    periodeFin: saisie.fin,
    evalueParUserId: userId,
    ...valeurs,
  });
  await journaliser(tx, organizationId, userId, "evaluation_collaborateur.etablir", id, { numero, debut: saisie.debut, fin: saisie.fin, note: valeurs.noteFinale, taux: valeurs.tauxRealisation });
  return { id, numero, nouvelle: true };
}

async function brouillon(tx: Transaction, organizationId: string, id: string) {
  const [e] = await tx
    .select()
    .from(evaluationsCollaborateurs)
    .where(and(eq(evaluationsCollaborateurs.organizationId, organizationId), eq(evaluationsCollaborateurs.id, id), isNull(evaluationsCollaborateurs.deletedAt)))
    .for("update");
  if (!e) throw new Error("Évaluation introuvable.");
  if (e.statut !== "brouillon") throw new Error("Cette évaluation est publiée : elle ne se modifie plus.");
  return e;
}

/**
 * Enregistre l'appréciation de la direction (note sur 20 en dixièmes, ou
 * nulle, et commentaire), recalcule les tâches au jour, et publie si demandé.
 */
export async function enregistrerEvaluationDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  saisie: { appreciation: number | null; commentaire: string | null; publier: boolean },
  userId: string,
  aujourdhui: string,
) {
  const e = await brouillon(tx, organizationId, id);
  const liste = (await tachesFixees(organizationId, e.periodeDebut, e.periodeFin, e.employeeId, tx)).get(e.employeeId) ?? [];
  const valeurs = chiffres(liste, aujourdhui, e.periodeFin, saisie.appreciation);
  const maintenant = new Date();
  // Le compte du collaborateur a pu être créé depuis : c'est lui qui lira.
  const [fiche] = await tx.select({ userId: employees.userId }).from(employees).where(eq(employees.id, e.employeeId));
  await tx
    .update(evaluationsCollaborateurs)
    .set({
      ...valeurs,
      userId: fiche?.userId ?? e.userId,
      noteAppreciation: saisie.appreciation,
      commentaire: saisie.commentaire,
      evalueParUserId: userId,
      ...(saisie.publier ? { statut: "publiee", publieeLe: maintenant } : {}),
      updatedAt: maintenant,
      version: sql`${evaluationsCollaborateurs.version} + 1`,
    })
    .where(eq(evaluationsCollaborateurs.id, id));
  await journaliser(
    tx,
    organizationId,
    userId,
    saisie.publier ? "evaluation_collaborateur.publier" : "evaluation_collaborateur.enregistrer",
    id,
    { note: valeurs.noteFinale, appreciation: saisie.appreciation, taux: valeurs.tauxRealisation },
    { note: e.noteFinale, appreciation: e.noteAppreciation, statut: e.statut },
  );
  return { numero: e.numero, userId: fiche?.userId ?? e.userId, noteFinale: valeurs.noteFinale, debut: e.periodeDebut, fin: e.periodeFin };
}

/** Retire un brouillon. Une évaluation publiée reste. */
export async function retirerEvaluationDans(tx: Transaction, organizationId: string, id: string, userId: string) {
  const e = await brouillon(tx, organizationId, id);
  const maintenant = new Date();
  await tx
    .update(evaluationsCollaborateurs)
    .set({ deletedAt: maintenant, updatedAt: maintenant, version: sql`${evaluationsCollaborateurs.version} + 1` })
    .where(eq(evaluationsCollaborateurs.id, id));
  await journaliser(tx, organizationId, userId, "evaluation_collaborateur.retirer", id, { numero: e.numero });
}

export async function evaluationComplete(organizationId: string, id: string) {
  const [e] = await db
    .select({
      evaluation: evaluationsCollaborateurs,
      nom: employees.nom,
      poste: employees.poste,
      service: employees.service,
      matricule: employees.matricule,
      evaluateur: users.fullName,
    })
    .from(evaluationsCollaborateurs)
    .innerJoin(employees, eq(employees.id, evaluationsCollaborateurs.employeeId))
    .leftJoin(users, eq(users.id, evaluationsCollaborateurs.evalueParUserId))
    .where(and(eq(evaluationsCollaborateurs.organizationId, organizationId), eq(evaluationsCollaborateurs.id, id), isNull(evaluationsCollaborateurs.deletedAt)));
  return e ?? null;
}

export interface ResumeEvaluation {
  id: string;
  numero: string;
  nom: string;
  service: string | null;
  periodeDebut: string;
  periodeFin: string;
  statut: string;
  tauxRealisation: number;
  noteFinale: number | null;
}

/** Les évaluations, de la plus récente période à la plus ancienne. `userId` : celles publiées pour ce compte seulement. */
export async function listeEvaluations(organizationId: string, filtre: { userId?: string } = {}, limite = 100): Promise<ResumeEvaluation[]> {
  return db
    .select({
      id: evaluationsCollaborateurs.id,
      numero: evaluationsCollaborateurs.numero,
      nom: employees.nom,
      service: employees.service,
      periodeDebut: evaluationsCollaborateurs.periodeDebut,
      periodeFin: evaluationsCollaborateurs.periodeFin,
      statut: evaluationsCollaborateurs.statut,
      tauxRealisation: evaluationsCollaborateurs.tauxRealisation,
      noteFinale: evaluationsCollaborateurs.noteFinale,
    })
    .from(evaluationsCollaborateurs)
    .innerJoin(employees, eq(employees.id, evaluationsCollaborateurs.employeeId))
    .where(
      and(
        eq(evaluationsCollaborateurs.organizationId, organizationId),
        isNull(evaluationsCollaborateurs.deletedAt),
        filtre.userId ? and(eq(evaluationsCollaborateurs.userId, filtre.userId), eq(evaluationsCollaborateurs.statut, "publiee")) : undefined,
      ),
    )
    .orderBy(desc(evaluationsCollaborateurs.periodeFin), employees.nom)
    .limit(limite);
}

/** Collaborateurs en poste, pour choisir qui évaluer. */
export async function collaborateursEvaluables(organizationId: string) {
  return db
    .select({ id: employees.id, nom: employees.nom, service: employees.service })
    .from(employees)
    .where(and(eq(employees.organizationId, organizationId), eq(employees.actif, true), isNull(employees.deletedAt)))
    .orderBy(employees.nom);
}

export type EvaluationComplete = NonNullable<Awaited<ReturnType<typeof evaluationComplete>>>;

/** Toutes les fiches d'une période exacte, par nom : l'impression en lot. */
export async function evaluationsDePeriode(organizationId: string, debut: string, fin: string): Promise<EvaluationComplete[]> {
  return db
    .select({
      evaluation: evaluationsCollaborateurs,
      nom: employees.nom,
      poste: employees.poste,
      service: employees.service,
      matricule: employees.matricule,
      evaluateur: users.fullName,
    })
    .from(evaluationsCollaborateurs)
    .innerJoin(employees, eq(employees.id, evaluationsCollaborateurs.employeeId))
    .leftJoin(users, eq(users.id, evaluationsCollaborateurs.evalueParUserId))
    .where(
      and(
        eq(evaluationsCollaborateurs.organizationId, organizationId),
        eq(evaluationsCollaborateurs.periodeDebut, debut),
        eq(evaluationsCollaborateurs.periodeFin, fin),
        isNull(evaluationsCollaborateurs.deletedAt),
      ),
    )
    .orderBy(employees.nom);
}

/**
 * Établit d'un coup la fiche de chaque collaborateur à qui des tâches ont été
 * fixées sur la période. Celles qui existent déjà restent telles quelles.
 * Rend le nombre de fiches créées.
 */
export async function etablirToutesDans(tx: Transaction, organizationId: string, debut: string, fin: string, userId: string, aujourdhui: string): Promise<number> {
  const parEmploye = await tachesFixees(organizationId, debut, fin, undefined, tx);
  let creees = 0;
  for (const employeeId of parEmploye.keys()) {
    const r = await etablirEvaluationDans(tx, organizationId, { employeeId, debut, fin }, userId, aujourdhui);
    if (r.nouvelle) creees += 1;
  }
  return creees;
}
