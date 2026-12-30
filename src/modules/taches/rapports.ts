import "server-only";

import { and, asc, desc, eq, gte, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import { after } from "next/server";

import { db } from "@/db";
import { auditLogs, employees, memberships, organizations, users } from "@/db/schema";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { newId } from "@/lib/ids";
import { moduleOuvert } from "@/lib/modules/garde";
import { prochainNumero, type Transaction } from "@/lib/sequences";
import { notifier } from "@/modules/communication/notifications";
import { jourLocal } from "@/modules/presences/calcul";

import { gestePermis, statutApres, type Acteur, type Geste, type Statut } from "./calcul";
import { appliquerGesteDans } from "./creation";
import {
  heureDuRappel,
  heureDuRecapSemaine,
  modifiable,
  refusJour,
  semaineDe,
  totalMinutes,
  type Attendu,
  type LigneRapport,
  type RapportResume,
  type StatutRapport,
} from "./rapports-regles";
import { rapportsJournaliers, rapportsJournaliersRappels, taches } from "./schema";
import { fuseauEntreprise } from "@/lib/reglages";

/**
 * Rapport journalier des tâches, côté base. Toute fonction prend l'entreprise
 * en premier argument et filtre dessus ; les actions (`./rapports-actions.ts`)
 * vérifient les droits avant d'appeler.
 */

async function fuseauDe(organizationId: string): Promise<string> {
  const [o] = await db.select({ fuseau: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId));
  return o?.fuseau || fuseauEntreprise();
}

/** Jour, heure et minute dans le fuseau de l'entreprise. */
export async function maintenantPour(organizationId: string, instant = new Date()): Promise<{ jour: string; heure: number; minute: number }> {
  const fuseau = await fuseauDe(organizationId);
  const parties = new Intl.DateTimeFormat("en-GB", { timeZone: fuseau, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(instant);
  const lire = (type: string) => Number(parties.find((p) => p.type === type)?.value ?? 0);
  return { jour: jourLocal(instant, fuseau), heure: lire("hour"), minute: lire("minute") };
}

export interface FicheAuteur {
  employeeId: string | null;
  nom: string;
  matricule: string | null;
  poste: string | null;
  service: string | null;
  /** Le compte du supérieur de l'organigramme, s'il en a un. */
  superieurUserId: string | null;
  superieurNom: string | null;
}

/** Qui écrit : sa fiche du Personnel si elle existe, sinon le nom du compte. */
export async function ficheAuteur(organizationId: string, userId: string, ex: Transaction | typeof db = db): Promise<FicheAuteur> {
  const [e] = await ex
    .select({
      id: employees.id,
      nom: employees.nom,
      matricule: employees.matricule,
      poste: employees.poste,
      service: employees.service,
      // Colonne écrite en toutes lettres : seule dans son FROM, Drizzle la rendrait sans
      // table, et la sous-requête lirait celle de `s`.
      superieurUserId: sql<string | null>`(select s.user_id from employees s where s.id = "employees"."superieur_id" and s.deleted_at is null)`,
      superieurNom: sql<string | null>`(select s.nom from employees s where s.id = "employees"."superieur_id" and s.deleted_at is null)`,
    })
    .from(employees)
    .where(and(eq(employees.organizationId, organizationId), eq(employees.userId, userId), isNull(employees.deletedAt)))
    .orderBy(desc(employees.actif))
    .limit(1);
  if (e) return { employeeId: e.id, nom: e.nom, matricule: e.matricule, poste: e.poste, service: e.service, superieurUserId: e.superieurUserId, superieurNom: e.superieurNom };
  const [u] = await ex.select({ nom: users.fullName }).from(users).where(eq(users.id, userId));
  return { employeeId: null, nom: u?.nom ?? "—", matricule: null, poste: null, service: null, superieurUserId: null, superieurNom: null };
}

/** Les comptes dont `userId` est le supérieur direct dans l'organigramme. */
export async function subordonnesDe(organizationId: string, userId: string): Promise<Set<string>> {
  const lignes = await db.execute<{ user_id: string }>(sql`
    select e.user_id
    from employees e
    join employees s on s.id = e.superieur_id
    where e.organization_id = ${organizationId} and e.deleted_at is null and e.user_id is not null
      and s.user_id = ${userId} and s.deleted_at is null
  `);
  return new Set(lignes.map((l) => l.user_id));
}

export async function rapportDu(organizationId: string, userId: string, jour: string) {
  const [r] = await db
    .select()
    .from(rapportsJournaliers)
    .where(and(eq(rapportsJournaliers.organizationId, organizationId), eq(rapportsJournaliers.userId, userId), eq(rapportsJournaliers.jour, jour), isNull(rapportsJournaliers.deletedAt)));
  return r ?? null;
}

/** Les rapports d'un compte, du plus récent au plus ancien. */
export async function rapportsDe(organizationId: string, userId: string, limite = 30) {
  return db
    .select({ id: rapportsJournaliers.id, numero: rapportsJournaliers.numero, jour: rapportsJournaliers.jour, statut: rapportsJournaliers.statut, minutes: rapportsJournaliers.minutes, commentaire: rapportsJournaliers.commentaire })
    .from(rapportsJournaliers)
    .where(and(eq(rapportsJournaliers.organizationId, organizationId), eq(rapportsJournaliers.userId, userId), isNull(rapportsJournaliers.deletedAt)))
    .orderBy(desc(rapportsJournaliers.jour))
    .limit(limite);
}

export interface TacheProposee {
  id: string;
  numero: string;
  titre: string;
  statut: Statut;
  echeance: string | null;
}

/**
 * Les tâches que le rapport propose : celles du compte encore ouvertes, et
 * celles qu'il a terminées ce jour-là.
 */
export async function tachesProposees(organizationId: string, userId: string, jour: string): Promise<TacheProposee[]> {
  const debut = new Date(`${jour}T00:00:00Z`);
  const fin = new Date(debut.getTime() + 24 * 3600 * 1000);
  return db
    .select({ id: taches.id, numero: taches.numero, titre: taches.titre, statut: taches.statut, echeance: taches.echeance })
    .from(taches)
    .where(
      and(
        eq(taches.organizationId, organizationId),
        eq(taches.assigneeUserId, userId),
        isNull(taches.deletedAt),
        or(inArray(taches.statut, ["a_faire", "en_cours"]), and(eq(taches.statut, "terminee"), gte(taches.termineeLe, debut), lt(taches.termineeLe, fin))),
      ),
    )
    .orderBy(sql`${taches.statut} = 'a_faire'`, asc(taches.echeance), asc(taches.numero))
    .limit(60);
}

async function journaliser(tx: Transaction, organizationId: string, userId: string, action: string, id: string, apres: Record<string, unknown>, avant?: Record<string, unknown>) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "rapport_journalier", entityId: id, before: avant ?? null, after: apres });
}

export interface SaisieRapport {
  jour: string;
  lignes: LigneRapport[];
  difficultes: string | null;
  prevuDemain: string | null;
}

/**
 * Enregistre le rapport du jour (brouillon), ou le soumet. Soumettre attribue
 * le numéro la première fois, et fait suivre les tâches liées : une ligne
 * « en cours » démarre une tâche à faire, une ligne « terminée » termine la
 * tâche avec son commentaire pour compte rendu — seulement là où le geste
 * est permis à l'auteur.
 */
export async function enregistrerRapportDans(
  tx: Transaction,
  organizationId: string,
  acteur: Acteur,
  saisie: SaisieRapport,
  soumettre: boolean,
  aujourdhui: string,
): Promise<{ id: string; numero: string | null; statut: StatutRapport; tachesMisesAJour: number }> {
  const refus = refusJour(saisie.jour, aujourdhui);
  if (refus) throw new Error(refus);
  if (soumettre && saisie.lignes.length === 0) throw new Error("Indiquez au moins une activité de la journée avant de soumettre.");

  const [existant] = await tx
    .select()
    .from(rapportsJournaliers)
    .where(and(eq(rapportsJournaliers.organizationId, organizationId), eq(rapportsJournaliers.userId, acteur.userId), eq(rapportsJournaliers.jour, saisie.jour), isNull(rapportsJournaliers.deletedAt)))
    .for("update");
  if (existant && !modifiable(existant.statut as StatutRapport)) throw new Error("Ce rapport est validé : il ne se modifie plus.");

  // Les tâches citées doivent être celles de l'entreprise ; on garde leur numéro et leur titre du moment.
  const ids = saisie.lignes.flatMap((l) => (l.tacheId ? [l.tacheId] : []));
  const connues = ids.length
    ? await tx
        .select({ id: taches.id, numero: taches.numero, titre: taches.titre, statut: taches.statut, creeParUserId: taches.creeParUserId, assigneeUserId: taches.assigneeUserId })
        .from(taches)
        .where(and(eq(taches.organizationId, organizationId), inArray(taches.id, ids), isNull(taches.deletedAt)))
    : [];
  const parId = new Map(connues.map((t) => [t.id, t]));
  const lignes = saisie.lignes.map((l) => {
    if (!l.tacheId) return l;
    const t = parId.get(l.tacheId);
    if (!t) throw new Error("Une tâche du rapport est introuvable.");
    if (!acteur.attribue && t.assigneeUserId !== acteur.userId && t.creeParUserId !== acteur.userId) throw new Error(`${t.numero} n'est pas l'une de vos tâches.`);
    return { ...l, numero: t.numero, libelle: t.titre };
  });

  const fiche = await ficheAuteur(organizationId, acteur.userId, tx);
  const maintenant = new Date();
  let numero = existant?.numero ?? null;
  if (soumettre && !numero) {
    const annee = saisie.jour.slice(0, 4);
    numero = await prochainNumero(tx, organizationId, { cle: "rapport_journalier", prefix: `RJT-${annee}-`, padding: 5, periode: annee });
  }
  const statut: StatutRapport = soumettre ? "soumis" : (existant?.statut as StatutRapport | undefined) === "a_reprendre" ? "a_reprendre" : existant?.statut === "soumis" ? "soumis" : "brouillon";
  const valeurs = {
    lignes,
    minutes: totalMinutes(lignes),
    difficultes: saisie.difficultes,
    prevuDemain: saisie.prevuDemain,
    employeeId: fiche.employeeId,
    statut,
    numero,
    ...(soumettre ? { soumisLe: maintenant } : {}),
  };

  let id: string;
  if (existant) {
    id = existant.id;
    await tx
      .update(rapportsJournaliers)
      .set({ ...valeurs, updatedAt: maintenant, version: sql`${rapportsJournaliers.version} + 1` })
      .where(eq(rapportsJournaliers.id, id));
  } else {
    id = newId();
    await tx.insert(rapportsJournaliers).values({ id, organizationId, userId: acteur.userId, jour: saisie.jour, ...valeurs });
  }

  let tachesMisesAJour = 0;
  if (soumettre) {
    for (const l of lignes) {
      const t = l.tacheId ? parId.get(l.tacheId) : undefined;
      if (!t) continue;
      const geste: Geste | null = l.statut === "terminee" ? "terminer" : l.statut === "en_cours" && t.statut === "a_faire" ? "demarrer" : null;
      if (!geste || !statutApres(geste, t.statut) || !gestePermis(geste, t, acteur)) continue;
      await appliquerGesteDans(tx, organizationId, t.id, geste, acteur, geste === "terminer" ? l.commentaire || `Terminée au rapport du ${saisie.jour}.` : null);
      tachesMisesAJour++;
    }
  }

  await journaliser(tx, organizationId, acteur.userId, soumettre ? "rapport_journalier.soumettre" : "rapport_journalier.enregistrer", id, { jour: saisie.jour, statut, numero, lignes: lignes.length, minutes: valeurs.minutes }, existant ? { statut: existant.statut, minutes: existant.minutes } : undefined);
  return { id, numero, statut, tachesMisesAJour };
}

/** Valider ou renvoyer un rapport soumis. Le droit d'examiner est vérifié par l'appelant (`peutExaminer`). */
export async function examinerRapportDans(
  tx: Transaction,
  organizationId: string,
  rapportId: string,
  examinateurUserId: string,
  decision: "valider" | "renvoyer",
  commentaire: string | null,
): Promise<{ userId: string; jour: string; numero: string | null }> {
  const [r] = await tx
    .select()
    .from(rapportsJournaliers)
    .where(and(eq(rapportsJournaliers.organizationId, organizationId), eq(rapportsJournaliers.id, rapportId), isNull(rapportsJournaliers.deletedAt)))
    .for("update");
  if (!r) throw new Error("Rapport introuvable.");
  if (r.statut !== "soumis") throw new Error("Seul un rapport soumis se valide ou se renvoie.");
  if (r.userId === examinateurUserId) throw new Error("On ne valide pas son propre rapport.");
  if (decision === "renvoyer" && (!commentaire || commentaire.trim().length < 3)) throw new Error("Indiquez ce qu'il faut reprendre.");
  const maintenant = new Date();
  const statut: StatutRapport = decision === "valider" ? "valide" : "a_reprendre";
  await tx
    .update(rapportsJournaliers)
    .set({ statut, examineParUserId: examinateurUserId, examineLe: maintenant, commentaire: commentaire?.trim() || null, updatedAt: maintenant, version: sql`${rapportsJournaliers.version} + 1` })
    .where(eq(rapportsJournaliers.id, rapportId));
  await journaliser(tx, organizationId, examinateurUserId, `rapport_journalier.${decision}`, rapportId, { statut, commentaire }, { statut: r.statut });
  return { userId: r.userId, jour: r.jour, numero: r.numero };
}

export interface RapportComplet {
  id: string;
  numero: string | null;
  userId: string;
  jour: string;
  statut: StatutRapport;
  lignes: LigneRapport[];
  minutes: number;
  difficultes: string | null;
  prevuDemain: string | null;
  soumisLe: Date | null;
  examineLe: Date | null;
  examinateur: string | null;
  commentaire: string | null;
  fiche: FicheAuteur;
}

export async function rapportComplet(organizationId: string, id: string): Promise<RapportComplet | null> {
  const [r] = await db
    .select({
      r: rapportsJournaliers,
      examinateur: sql<string | null>`(select ${users.fullName} from ${users} where ${users.id} = ${rapportsJournaliers.examineParUserId})`,
    })
    .from(rapportsJournaliers)
    .where(and(eq(rapportsJournaliers.organizationId, organizationId), eq(rapportsJournaliers.id, id), isNull(rapportsJournaliers.deletedAt)));
  if (!r) return null;
  const fiche = await ficheAuteur(organizationId, r.r.userId);
  return {
    id: r.r.id,
    numero: r.r.numero,
    userId: r.r.userId,
    jour: r.r.jour,
    statut: r.r.statut as StatutRapport,
    lignes: r.r.lignes,
    minutes: r.r.minutes,
    difficultes: r.r.difficultes,
    prevuDemain: r.r.prevuDemain,
    soumisLe: r.r.soumisLe,
    examineLe: r.r.examineLe,
    examinateur: r.examinateur,
    commentaire: r.r.commentaire,
    fiche,
  };
}

/**
 * Qui doit rendre un rapport : les collaborateurs EN POSTE du Personnel qui
 * ont un compte actif. Un compte sans fiche n'est pas attendu (le
 * propriétaire, un prestataire), mais son rapport compte s'il en rend un.
 */
export async function attendus(organizationId: string): Promise<Attendu[]> {
  const lignes = await db
    .selectDistinctOn([employees.userId], { userId: employees.userId, nom: employees.nom, service: employees.service })
    .from(employees)
    .innerJoin(memberships, and(eq(memberships.userId, employees.userId), eq(memberships.organizationId, organizationId), eq(memberships.status, "actif")))
    .where(and(eq(employees.organizationId, organizationId), eq(employees.actif, true), isNull(employees.deletedAt), sql`${employees.userId} is not null`))
    .orderBy(employees.userId, employees.nom);
  return lignes.map((l) => ({ userId: l.userId!, nom: l.nom, service: l.service })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/** Les rapports de la période, avec le nom et le service de leur auteur. `userIds` : seulement ceux-là. */
export async function rapportsPeriode(organizationId: string, du: string, au: string, userIds?: ReadonlySet<string>): Promise<RapportResume[]> {
  if (userIds && userIds.size === 0) return [];
  const lignes = await db
    .select({
      id: rapportsJournaliers.id,
      userId: rapportsJournaliers.userId,
      jour: rapportsJournaliers.jour,
      statut: rapportsJournaliers.statut,
      lignes: rapportsJournaliers.lignes,
      nom: sql<string>`coalesce(${employees.nom}, (select ${users.fullName} from ${users} where ${users.id} = ${rapportsJournaliers.userId}), '—')`,
      service: employees.service,
    })
    .from(rapportsJournaliers)
    .leftJoin(employees, eq(employees.id, rapportsJournaliers.employeeId))
    .where(
      and(
        eq(rapportsJournaliers.organizationId, organizationId),
        isNull(rapportsJournaliers.deletedAt),
        gte(rapportsJournaliers.jour, du),
        lte(rapportsJournaliers.jour, au),
        userIds ? inArray(rapportsJournaliers.userId, [...userIds]) : undefined,
      ),
    )
    .orderBy(asc(rapportsJournaliers.jour));
  return lignes.map((l) => ({ ...l, statut: l.statut as StatutRapport }));
}

export interface TacheEnRetard {
  numero: string;
  titre: string;
  echeance: string;
  responsable: string;
  statut: Statut;
}

/** Tâches encore ouvertes dont l'échéance est passée au jour donné. */
export async function tachesEnRetard(organizationId: string, jour: string, limite = 30): Promise<TacheEnRetard[]> {
  const lignes = await db
    .select({
      numero: taches.numero,
      titre: taches.titre,
      echeance: taches.echeance,
      statut: taches.statut,
      responsable: sql<string>`coalesce((select e.nom from employees e where e.id = ${taches.assigneeEmployeId}), (select ${users.fullName} from ${users} where ${users.id} = ${taches.assigneeUserId}), '—')`,
    })
    .from(taches)
    .where(and(eq(taches.organizationId, organizationId), isNull(taches.deletedAt), inArray(taches.statut, ["a_faire", "en_cours"]), lt(taches.echeance, jour)))
    .orderBy(asc(taches.echeance))
    .limit(limite);
  return lignes.map((l) => ({ ...l, echeance: l.echeance! }));
}

/** Tâches créées dans la période (toutes, annulées comprises). */
export async function tachesCreees(organizationId: string, du: string, au: string): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(taches)
    .where(and(eq(taches.organizationId, organizationId), isNull(taches.deletedAt), gte(taches.createdAt, new Date(`${du}T00:00:00Z`)), lt(taches.createdAt, new Date(new Date(`${au}T00:00:00Z`).getTime() + 24 * 3600 * 1000))));
  return r?.n ?? 0;
}

// ---------------------------------------------------------------- rappels

const PAS_MS = 15 * 60 * 1000;
const verifiees = new Map<string, number>();

/** Pose le rappel (une fois par compte, jour et genre) ; vrai s'il est nouveau. */
async function poserRappel(organizationId: string, userId: string, jour: string, genre: "rappel" | "semaine"): Promise<boolean> {
  const poses = await db.insert(rapportsJournaliersRappels).values({ id: newId(), organizationId, userId, jour, genre }).onConflictDoNothing().returning({ id: rapportsJournaliersRappels.id });
  return poses.length > 0;
}

/**
 * À 17 h 30 (lundi à vendredi), prévient chaque collaborateur attendu qui n'a
 * pas soumis son rapport du jour. Le vendredi à 18 h, prévient qui suit les
 * rapports que le récap de la semaine est prêt à imprimer.
 */
export async function rappelerRapports(organizationId: string, instant = new Date()): Promise<void> {
  const { jour, heure, minute } = await maintenantPour(organizationId, instant);
  if (heureDuRappel(jour, heure, minute)) {
    const [qui, rendus] = await Promise.all([attendus(organizationId), rapportsPeriode(organizationId, jour, jour)]);
    const ont = new Set(rendus.filter((r) => r.statut === "soumis" || r.statut === "valide").map((r) => r.userId));
    for (const a of qui) {
      if (ont.has(a.userId)) continue;
      if (!(await poserRappel(organizationId, a.userId, jour, "rappel"))) continue;
      await notifier(organizationId, [a.userId], {
        categorie: "tache",
        titre: "Votre rapport du jour n'est pas encore soumis",
        corps: "Dites ce que vous avez fait sur vos tâches aujourd'hui, ce qui bloque et ce que vous prévoyez demain.",
        lien: "/taches/rapport",
      });
    }
  }
  if (heureDuRecapSemaine(jour, heure)) {
    const semaine = semaineDe(jour);
    const suivent = await utilisateursAyantDroit(organizationId, "taches.rapport.suivre");
    for (const u of suivent) {
      if (!(await poserRappel(organizationId, u, semaine.du, "semaine"))) continue;
      await notifier(organizationId, [u], {
        categorie: "tache",
        titre: "Rapport des tâches de la semaine prêt à imprimer",
        corps: `${semaine.libelle}. Pour la réunion de direction du lundi.`,
        lien: `/imprimer/rapport-taches?periode=semaine&jour=${semaine.du}`,
      });
    }
  }
}

/** Rappels APRÈS la réponse, au plus une vérification par quart d'heure et par processus. */
export function rappelerRapportsApresReponse(organizationId: string | null): void {
  if (!organizationId || !moduleOuvert("taches")) return;
  const maintenant = Date.now();
  if (maintenant - (verifiees.get(organizationId) ?? 0) < PAS_MS) return;
  verifiees.set(organizationId, maintenant);
  after(async () => {
    try {
      await rappelerRapports(organizationId);
    } catch (erreur) {
      console.error("Rappels des rapports journaliers", erreur);
    }
  });
}
