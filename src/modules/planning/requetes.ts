import "server-only";

import { and, asc, eq, gt, gte, inArray, isNull, lt, lte, ne, or, sql } from "drizzle-orm";

import { db } from "@/db";
import { organizations } from "@/db/schema";
import { commerciaux } from "@/modules/commerciaux/schema";
import { reunionParticipants, reunions } from "@/modules/meeting/schema";
import { missions } from "@/modules/missions/schema";
import { missionnairesOrdre, ordresMission } from "@/modules/ordres-mission/schema";
import { attributionsPerdiem } from "@/modules/perdiem/schema";
import { employees } from "@/modules/personnes/schema";
import { jourLocal } from "@/modules/presences/calcul";
import { conges, demandesPermission, joursFeries } from "@/modules/presences/schema";
import { journauxChantier } from "@/modules/projets/journal-schema";
import { projets } from "@/modules/projets/schema";
import { actionsProspection, plansProspection, prospects } from "@/modules/prospection/schema";
import { taches, tachesIntervenants } from "@/modules/taches/schema";
import { visites } from "@/modules/visiteurs/schema";

import { titulaireAgenda } from "./agenda-titulaire";
import type { GenreEvenement, ModeEvenement } from "./agenda-regles";
import type { Creneau, Plage } from "./calcul";
import {
  fusionner,
  periodeChantier,
  periodeConge,
  periodeEvenement,
  periodeMission,
  periodeOrdreMission,
  periodePerdiem,
  periodePermission,
  periodeProspection,
  periodeReunion,
  periodesDepartement,
  periodesSemaineType,
  periodesTache,
  periodeVisite,
  sansSemaineTypeAbsente,
  type Lecteur,
} from "./deduites";
import { creneauxPlanning, evenementsAgenda, horairesPlanning, planningsDepartement, programmesAgenda, semainesTypes } from "./schema";
import { fuseauEntreprise as fuseauParDefaut } from "@/lib/reglages";

export async function fuseauEntreprise(organizationId: string): Promise<string> {
  const [org] = await db.select({ fuseau: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId));
  return org?.fuseau || fuseauParDefaut();
}

export interface MembrePlanning {
  userId: string;
  nom: string;
}

/** Les membres actifs : ceux dont on tient le planning. */
export async function membresPlanning(organizationId: string): Promise<MembrePlanning[]> {
  const lignes = await db.execute<{ user_id: string; nom: string }>(sql`
    select m.user_id, u.full_name as nom
    from memberships m join users u on u.id = m.user_id
    where m.organization_id = ${organizationId} and m.status = 'actif'
    order by u.full_name
  `);
  return lignes.map((l) => ({ userId: l.user_id, nom: l.nom }));
}

export interface CollaborateurPlanning extends MembrePlanning {
  employeeId: string | null;
  poste: string | null;
  service: string | null;
}

/** Les comptes actifs avec leur poste et leur service au Personnel, pour le planning commun. */
export async function equipePlanning(organizationId: string): Promise<CollaborateurPlanning[]> {
  const lignes = await db.execute<{ user_id: string; nom: string; employee_id: string | null; poste: string | null; service: string | null }>(sql`
    select m.user_id, u.full_name as nom, e.id as employee_id, e.poste, e.service
    from memberships m
    join users u on u.id = m.user_id
    left join lateral (
      select x.id, x.poste, x.service from employees x
      where x.organization_id = m.organization_id and x.user_id = m.user_id and x.deleted_at is null and x.actif
      order by x.debut desc nulls last limit 1
    ) e on true
    where m.organization_id = ${organizationId} and m.status = 'actif' and m.deleted_at is null
    order by u.full_name
  `);
  return lignes.map((l) => ({ userId: l.user_id, nom: l.nom, employeeId: l.employee_id, poste: l.poste, service: l.service }));
}

/** Créneaux qui touchent la fenêtre, pour ces personnes (toutes si la liste est absente). */
export async function creneauxSur(organizationId: string, du: Date, au: Date, userIds?: string[]): Promise<Creneau[]> {
  if (userIds && userIds.length === 0) return [];
  return db
    .select({
      id: creneauxPlanning.id,
      userId: creneauxPlanning.userId,
      statut: creneauxPlanning.statut,
      debut: creneauxPlanning.debut,
      fin: creneauxPlanning.fin,
      lieu: creneauxPlanning.lieu,
      note: creneauxPlanning.note,
    })
    .from(creneauxPlanning)
    .where(
      and(
        eq(creneauxPlanning.organizationId, organizationId),
        isNull(creneauxPlanning.deletedAt),
        lt(creneauxPlanning.debut, au),
        gt(creneauxPlanning.fin, du),
        userIds ? inArray(creneauxPlanning.userId, userIds) : undefined,
      ),
    )
    .orderBy(asc(creneauxPlanning.debut));
}

/** Semaine type de chacun, rangée par personne. */
export async function horairesDe(organizationId: string, userIds?: string[]): Promise<Map<string, Plage[]>> {
  const parPersonne = new Map<string, Plage[]>();
  if (userIds && userIds.length === 0) return parPersonne;
  const lignes = await db
    .select({ userId: horairesPlanning.userId, jour: horairesPlanning.jour, debutMinutes: horairesPlanning.debutMinutes, finMinutes: horairesPlanning.finMinutes })
    .from(horairesPlanning)
    .where(
      and(
        eq(horairesPlanning.organizationId, organizationId),
        isNull(horairesPlanning.deletedAt),
        userIds ? inArray(horairesPlanning.userId, userIds) : undefined,
      ),
    )
    .orderBy(asc(horairesPlanning.jour), asc(horairesPlanning.debutMinutes));
  for (const l of lignes) {
    const liste = parPersonne.get(l.userId) ?? [];
    liste.push({ jour: l.jour, debutMinutes: l.debutMinutes, finMinutes: l.finMinutes });
    parPersonne.set(l.userId, liste);
  }
  return parPersonne;
}

/** Les jours fériés de l'entreprise entre ces deux jours compris. */
export async function feriesSur(organizationId: string, du: string, au: string, base: Pick<typeof db, "select"> = db): Promise<Set<string>> {
  const lignes = await base
    .select({ jour: joursFeries.jour })
    .from(joursFeries)
    .where(and(eq(joursFeries.organizationId, organizationId), isNull(joursFeries.deletedAt), gte(joursFeries.jour, du), lte(joursFeries.jour, au)));
  return new Set(lignes.map((l) => l.jour));
}

/**
 * Tout ce que les autres modules savent déjà de ces personnes : congés et
 * permissions accordés, missions, perdiem, réunions, tâches, visiteurs
 * attendus, prospection, fiches de chantier, agenda de la Présidente,
 * plannings de département validés, semaines types. Chaque source se lit dans son module, filtrée sur l'entreprise ;
 * le titre et le lien de chaque pièce suivent les droits de `lecteur`.
 *
 * Les bornes en base sont larges — une mission sans heure de départ, une
 * réunion qui déborde — et `fusionner` coupe ensuite au plus juste.
 */
export async function periodesDeduites(organizationId: string, du: Date, au: Date, userIds: string[], lecteur: Lecteur, fuseau: string, maintenant = new Date()): Promise<Creneau[]> {
  if (userIds.length === 0) return [];
  const [duIso, auIso] = [du.toISOString(), au.toISOString()];
  const salarie = and(eq(employees.organizationId, organizationId), inArray(employees.userId, userIds));

  const [jourDu, jourAu] = [jourLocal(du, fuseau), jourLocal(au, fuseau)];
  const auPersonnel = new Set(userIds);

  const [lignesConges, lignesMissions, lignesReunions, autres] = await Promise.all([
    db
      .select({
        id: conges.id,
        numero: conges.numero,
        nature: conges.nature,
        debut: conges.debut,
        fin: conges.fin,
        debutDemi: conges.debutDemi,
        finDemi: conges.finDemi,
        userId: employees.userId,
      })
      .from(conges)
      .innerJoin(employees, and(eq(employees.id, conges.employeeId), salarie))
      .where(
        and(
          eq(conges.organizationId, organizationId),
          isNull(conges.deletedAt),
          eq(conges.statut, "approuve"),
          lte(conges.debut, jourLocal(au, fuseau)),
          gte(conges.fin, jourLocal(du, fuseau)),
        ),
      ),
    db
      .select({
        id: missions.id,
        reference: missions.reference,
        titre: missions.titre,
        lieu: missions.lieu,
        statut: missions.statut,
        echeanceLe: missions.echeanceLe,
        debuteLe: missions.debuteLe,
        clotureLe: missions.clotureLe,
        userId: employees.userId,
      })
      .from(missions)
      .innerJoin(employees, and(eq(employees.id, missions.employeId), salarie))
      .where(
        and(
          eq(missions.organizationId, organizationId),
          isNull(missions.deletedAt),
          ne(missions.statut, "annulee"),
          sql`coalesce(${missions.debuteLe}, ${missions.echeanceLe} - interval '1 day') < ${auIso}::timestamptz`,
          or(eq(missions.statut, "en_cours"), sql`coalesce(${missions.clotureLe}, ${missions.echeanceLe}) > ${duIso}::timestamptz`),
        ),
      ),
    db
      .select({
        id: reunions.id,
        numero: reunions.numero,
        titre: reunions.titre,
        statut: reunions.statut,
        debutPrevu: reunions.debutPrevu,
        dureeMinutes: reunions.dureeMinutes,
        ouverteLe: reunions.ouverteLe,
        termineeLe: reunions.termineeLe,
        organisateurUserId: reunions.organisateurUserId,
        userId: reunionParticipants.userId,
        rejointLe: reunionParticipants.rejointLe,
        lecteurInvite: sql<boolean>`exists (
          select 1 from reunion_participants q
          where q.organization_id = ${organizationId} and q.reunion_id = ${reunions.id}
            and q.user_id = ${lecteur.userId} and q.deleted_at is null
        )`,
      })
      .from(reunionParticipants)
      .innerJoin(reunions, and(eq(reunions.id, reunionParticipants.reunionId), eq(reunions.organizationId, organizationId)))
      .where(
        and(
          eq(reunionParticipants.organizationId, organizationId),
          isNull(reunionParticipants.deletedAt),
          isNull(reunions.deletedAt),
          inArray(reunionParticipants.userId, userIds),
          ne(reunions.statut, "annulee"),
          // Une réunion s'ouvre parfois avant l'heure prévue.
          sql`least(${reunions.ouverteLe}, ${reunions.debutPrevu}) < ${auIso}::timestamptz`,
          or(eq(reunions.statut, "en_cours"), sql`coalesce(${reunions.termineeLe}, ${reunions.debutPrevu} + make_interval(mins => ${reunions.dureeMinutes})) > ${duIso}::timestamptz`),
        ),
      ),
    autresPeriodes(),
  ]);

  return fusionner(
    [],
    [
      ...lignesConges.flatMap((c) => (c.userId ? [periodeConge({ ...c, userId: c.userId }, lecteur, fuseau)] : [])),
      ...lignesMissions.flatMap((m) => (m.userId ? [periodeMission({ ...m, userId: m.userId }, lecteur, maintenant, fuseau)] : [])),
      ...lignesReunions.map(({ rejointLe, lecteurInvite, ...r }) => periodeReunion({ ...r, rejoint: rejointLe !== null, lecteurInvite: lecteurInvite === true }, lecteur, maintenant)),
      ...autres,
    ],
    { du, au },
  );

  async function autresPeriodes(): Promise<(Creneau | null)[]> {
    const [permissions, ordres, perdiems, lignesTaches, lignesVisites, prospections, fiches, evenements, titulaire, departements, semaines, feries] = await Promise.all([
      db
        .select({
          id: demandesPermission.id,
          numero: demandesPermission.numero,
          genre: demandesPermission.genre,
          debut: demandesPermission.debut,
          fin: demandesPermission.fin,
          heureDebut: demandesPermission.heureDebut,
          heureFin: demandesPermission.heureFin,
          userId: employees.userId,
        })
        .from(demandesPermission)
        .innerJoin(employees, and(eq(employees.id, demandesPermission.employeeId), salarie))
        .where(
          and(
            eq(demandesPermission.organizationId, organizationId),
            isNull(demandesPermission.deletedAt),
            eq(demandesPermission.statut, "approuve"),
            lte(demandesPermission.debut, jourAu),
            gte(demandesPermission.fin, jourDu),
          ),
        ),
      db
        .select({ id: ordresMission.id, numero: ordresMission.numero, destination: ordresMission.destination, depart: ordresMission.depart, retour: ordresMission.retour, userId: employees.userId })
        .from(missionnairesOrdre)
        .innerJoin(ordresMission, eq(ordresMission.id, missionnairesOrdre.ordreId))
        .innerJoin(employees, and(eq(employees.id, missionnairesOrdre.employeeId), salarie))
        .where(
          and(
            eq(ordresMission.organizationId, organizationId),
            isNull(ordresMission.deletedAt),
            inArray(ordresMission.statut, ["valide", "regle"]),
            lte(ordresMission.depart, jourAu),
            gte(ordresMission.retour, jourDu),
          ),
        ),
      db
        .select({ id: attributionsPerdiem.id, numero: attributionsPerdiem.numero, debut: attributionsPerdiem.debut, jours: attributionsPerdiem.jours, userId: employees.userId })
        .from(attributionsPerdiem)
        .innerJoin(employees, and(eq(employees.id, attributionsPerdiem.employeeId), salarie))
        .where(
          and(
            eq(attributionsPerdiem.organizationId, organizationId),
            isNull(attributionsPerdiem.deletedAt),
            ne(attributionsPerdiem.statut, "annule"),
            // Rattaché à une mission, il double sa période : c'est elle qui parle.
            isNull(attributionsPerdiem.missionId),
            sql`not exists (select 1 from ${missionnairesOrdre} m where m.perdiem_id = ${attributionsPerdiem.id})`,
            lte(attributionsPerdiem.debut, jourAu),
            sql`${attributionsPerdiem.debut} + ${attributionsPerdiem.jours} > ${jourDu}::date`,
          ),
        ),
      db.execute<{ id: string; numero: string; titre: string; statut: "a_faire" | "en_cours" | "terminee"; date_debut: string | null; echeance: string | null; heure_debut: string | null; heure_fin: string | null; demarree_le: string | Date | null; terminee_le: string | Date | null; user_id: string }>(sql`
        select t.id, t.numero, t.titre, t.statut, t.date_debut::text as date_debut, t.echeance::text as echeance, t.heure_debut, t.heure_fin, t.demarree_le, t.terminee_le, q.user_id
        from ${taches} t
        join lateral (
          select case when t.assignee_employe_id is null then t.assignee_user_id else (select e.user_id from ${employees} e where e.id = t.assignee_employe_id) end as user_id
          union
          select e.user_id from ${tachesIntervenants} i join ${employees} e on e.id = i.employee_id
          where i.tache_id = t.id and i.deleted_at is null
        ) q on q.user_id is not null
        where t.organization_id = ${organizationId} and t.deleted_at is null and t.statut <> 'annulee'
          and coalesce(least(t.date_debut, t.echeance), t.demarree_le::date, t.terminee_le::date) <= ${jourAu}::date
          and (t.statut <> 'terminee' or greatest(t.echeance, t.date_debut, t.terminee_le::date) >= ${jourDu}::date - 1)
      `),
      db
        .select({ id: visites.id, numero: visites.numero, nom: visites.nom, statut: visites.statut, userId: visites.visiteUserId, attenduLe: visites.attenduLe, arriveeLe: visites.arriveeLe, sortieLe: visites.sortieLe })
        .from(visites)
        .where(
          and(
            eq(visites.organizationId, organizationId),
            isNull(visites.deletedAt),
            ne(visites.statut, "annulee"),
            inArray(visites.visiteUserId, userIds),
            sql`coalesce(${visites.arriveeLe}, ${visites.attenduLe}) < ${auIso}::timestamptz`,
            sql`coalesce(${visites.sortieLe}, ${visites.arriveeLe}, ${visites.attenduLe}) > ${duIso}::timestamptz - interval '1 day'`,
          ),
        ),
      db
        .select({ id: actionsProspection.id, canal: actionsProspection.canal, objet: actionsProspection.objet, jour: actionsProspection.datePrevue, heure: actionsProspection.heure, prospect: prospects.nom, userId: commerciaux.userId })
        .from(actionsProspection)
        .innerJoin(prospects, and(eq(prospects.id, actionsProspection.prospectId), isNull(prospects.deletedAt)))
        .innerJoin(plansProspection, and(eq(plansProspection.id, prospects.planId), isNull(plansProspection.deletedAt)))
        .innerJoin(commerciaux, eq(commerciaux.id, plansProspection.commercialId))
        .where(
          and(
            eq(actionsProspection.organizationId, organizationId),
            isNull(actionsProspection.deletedAt),
            ne(actionsProspection.statut, "annulee"),
            inArray(commerciaux.userId, userIds),
            gte(actionsProspection.datePrevue, jourDu),
            lte(actionsProspection.datePrevue, jourAu),
          ),
        ),
      db
        .select({ id: journauxChantier.id, userId: journauxChantier.redigeParUserId, projetId: journauxChantier.projetId, projet: projets.nom, modele: journauxChantier.modele, jour: journauxChantier.jour })
        .from(journauxChantier)
        .innerJoin(projets, eq(projets.id, journauxChantier.projetId))
        .where(
          and(
            eq(journauxChantier.organizationId, organizationId),
            isNull(journauxChantier.deletedAt),
            inArray(journauxChantier.statut, ["soumis", "valide"]),
            inArray(journauxChantier.redigeParUserId, userIds),
            gte(journauxChantier.jour, jourDu),
            lte(journauxChantier.jour, jourAu),
          ),
        ),
      db
        .select()
        .from(evenementsAgenda)
        .where(and(eq(evenementsAgenda.organizationId, organizationId), isNull(evenementsAgenda.deletedAt), eq(evenementsAgenda.statut, "prevu"), lt(evenementsAgenda.debut, au), gt(evenementsAgenda.fin, du))),
      titulaireAgenda(organizationId),
      db
        .select({ id: planningsDepartement.id, numero: planningsDepartement.numero, lignes: planningsDepartement.lignes, projetIds: planningsDepartement.projetIds })
        .from(planningsDepartement)
        .where(
          and(
            eq(planningsDepartement.organizationId, organizationId),
            isNull(planningsDepartement.deletedAt),
            eq(planningsDepartement.statut, "valide"),
            lte(planningsDepartement.debut, jourAu),
            gte(planningsDepartement.fin, jourDu),
          ),
        ),
      db
        .select({ id: semainesTypes.id, userId: semainesTypes.userId, debut: semainesTypes.debut, fin: semainesTypes.fin, nom: programmesAgenda.nom, lignes: programmesAgenda.lignes })
        .from(semainesTypes)
        .innerJoin(programmesAgenda, and(eq(programmesAgenda.id, semainesTypes.programmeId), isNull(programmesAgenda.deletedAt)))
        .where(
          and(
            eq(semainesTypes.organizationId, organizationId),
            isNull(semainesTypes.deletedAt),
            inArray(semainesTypes.userId, userIds),
            lte(semainesTypes.debut, jourAu),
            or(isNull(semainesTypes.fin), gte(semainesTypes.fin, jourDu)),
          ),
        ),
      feriesSur(organizationId, jourDu, jourAu),
    ]);

    const idsProjets = [...new Set(departements.flatMap((d) => d.projetIds))];
    const nomsProjets = new Map(
      idsProjets.length === 0
        ? []
        : (await db.select({ id: projets.id, nom: projets.nom }).from(projets).where(and(eq(projets.organizationId, organizationId), inArray(projets.id, idsProjets)))).map((p) => [p.id, p.nom] as const),
    );
    const instant = (v: string | Date | null) => (v === null ? null : new Date(v));

    return [
      ...permissions.flatMap((p) => (p.userId ? [periodePermission({ ...p, userId: p.userId }, lecteur, fuseau)] : [])),
      ...ordres.flatMap((o) => (o.userId ? [periodeOrdreMission({ ...o, userId: o.userId }, lecteur, fuseau)] : [])),
      ...perdiems.flatMap((p) => (p.userId && p.debut ? [periodePerdiem({ ...p, userId: p.userId, debut: p.debut }, lecteur, fuseau)] : [])),
      ...lignesTaches
        .filter((t) => auPersonnel.has(t.user_id))
        .flatMap((t) =>
          periodesTache(
            {
              id: t.id,
              numero: t.numero,
              titre: t.titre,
              statut: t.statut,
              userId: t.user_id,
              dateDebut: t.date_debut,
              echeance: t.echeance,
              heureDebut: t.heure_debut,
              heureFin: t.heure_fin,
              demarreeLe: instant(t.demarree_le),
              termineeLe: instant(t.terminee_le),
            },
            lecteur,
            maintenant,
            fuseau,
          ),
        ),
      ...lignesVisites.flatMap((v) => (v.userId ? [periodeVisite({ ...v, userId: v.userId }, lecteur, maintenant)] : [])),
      ...prospections.flatMap((a) => (a.userId ? [periodeProspection({ ...a, userId: a.userId }, lecteur, fuseau)] : [])),
      ...fiches.flatMap((f) => (f.userId ? [periodeChantier({ ...f, userId: f.userId }, lecteur, fuseau)] : [])),
      ...evenements.flatMap((e) =>
        [...new Set([...(titulaire ? [titulaire.userId] : []), ...e.participants])]
          .filter((u) => auPersonnel.has(u))
          .map((u) => periodeEvenement({ ...e, genre: e.genre as GenreEvenement, mode: e.mode as ModeEvenement }, u, lecteur, titulaire?.userId ?? null, fuseau)),
      ),
      ...departements.flatMap((d) => periodesDepartement({ id: d.id, numero: d.numero ?? "", lignes: d.lignes, projets: nomsProjets }, fuseau)).filter((c) => auPersonnel.has(c.userId)),
      ...semaines.flatMap((s) => periodesSemaineType(s, jourDu, jourAu, fuseau, feries)),
    ];
  }
}

/**
 * Le planning complet de ces personnes sur la fenêtre : créneaux saisis et
 * périodes déduites, fusionnés.
 */
export async function planningSur(organizationId: string, du: Date, au: Date, userIds: string[], lecteur: Lecteur, fuseau: string, maintenant = new Date()): Promise<Creneau[]> {
  const [saisis, deduites] = await Promise.all([creneauxSur(organizationId, du, au, userIds), periodesDeduites(organizationId, du, au, userIds, lecteur, fuseau, maintenant)]);
  return sansSemaineTypeAbsente(fusionner(saisis, deduites));
}
