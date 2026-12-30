import "server-only";

import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { newId } from "@/lib/ids";
import { prochainNumero } from "@/lib/sequences";
import { commerciaux } from "@/modules/commerciaux/schema";
import { piecesCommerciales } from "@/modules/facturation/schema";
import { employees } from "@/modules/personnes/schema";
import { HEURE, estCanal, estDate, type Canal } from "@/modules/prospection/regles";
import { plansProspection, prospects } from "@/modules/prospection/schema";
import { tiers } from "@/modules/tiers/schema";

import {
  PROBABILITE_ETAPE,
  estEtape,
  estOuverte,
  formatNumeroAffaire,
  normaliserEtiquettes,
  passageEtapePermis,
  probabiliteApres,
  type Etape,
  type StatutEchange,
} from "./regles";
import { affaires, echangesClients, type Affaire } from "./schema";
import { FUSEAU_SQL } from "@/lib/fuseau-sql";

export { aujourdhuiPour } from "@/modules/reglement/requetes";

const propre = (v: string | null | undefined, max = 500): string | null => {
  const t = (v ?? "").trim();
  return t ? t.slice(0, max) : null;
};

const enJour = (v: string | Date | null): string | null => (v === null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

/** Nom du commercial : celui de sa fiche collaborateur, sinon du compte, sinon saisi. */
const nomCommercial = sql<string>`coalesce(${employees.nom}, ${users.fullName}, ${commerciaux.nom})`;

// ================================================================ lecture

export interface EchangeVue {
  id: string;
  tiersId: string;
  affaireId: string | null;
  dateEchange: string;
  heure: string | null;
  canal: Canal;
  objet: string;
  statut: StatutEchange;
  compteRendu: string | null;
  responsable: string | null;
  auteur: string | null;
}

export interface EnvoiVue {
  id: string;
  le: string;
  canal: "email" | "whatsapp";
  objet: string | null;
  origine: string;
  statut: string;
}

export interface AffaireCourte {
  id: string;
  numero: string;
  titre: string;
  etape: Etape;
  montant: number;
  probabilite: number;
  dateCloturePrevue: string | null;
}

export interface SuiviClient {
  etiquettes: string[];
  /** Dernier contact noté : échange fait, pièce ou relance envoyée, action de prospection. `AAAA-MM-JJ`. */
  dernierContact: string | null;
  /** Prochain suivi planifié. */
  prochainSuivi: string | null;
  echanges: EchangeVue[];
  envois: EnvoiVue[];
  affaires: AffaireCourte[];
}

/** Échanges gardés par client pour le panneau : les suivis à faire, puis les derniers faits. */
const ECHANGES_PAR_CLIENT = 8;
const ENVOIS_PAR_CLIENT = 5;

/**
 * La relation client de tout le fichier, pour le panneau de la liste :
 * quelques requêtes, quel que soit le nombre de clients.
 */
export async function suiviClients(organizationId: string): Promise<Map<string, SuiviClient>> {
  const [etiquettes, echanges, envois, contacts, ouvertes] = await Promise.all([
    db
      .select({ id: tiers.id, etiquettes: tiers.etiquettes })
      .from(tiers)
      .where(and(eq(tiers.organizationId, organizationId), eq(tiers.estClient, true), isNull(tiers.deletedAt))),
    db.execute<{
      id: string;
      tiers_id: string;
      affaire_id: string | null;
      date_echange: string | Date;
      heure: string | null;
      canal: Canal;
      objet: string;
      statut: StatutEchange;
      compte_rendu: string | null;
      responsable: string | null;
      auteur: string | null;
    }>(sql`
      select * from (
        select e.id, e.tiers_id, e.affaire_id, e.date_echange, e.heure, e.canal, e.objet, e.statut, e.compte_rendu,
          r.full_name as responsable, coalesce(a.full_name, c.full_name) as auteur,
          row_number() over (
            partition by e.tiers_id
            order by (e.statut = 'prevue') desc, e.date_echange desc, e.created_at desc
          ) as rang
        from echanges_clients e
          left join users r on r.id = e.responsable_user_id
          left join users a on a.id = e.realisee_par
          left join users c on c.id = e.cree_par
        where e.organization_id = ${organizationId} and e.deleted_at is null and e.tiers_id is not null and e.statut <> 'annulee'
      ) x
      where x.rang <= ${ECHANGES_PAR_CLIENT}
    `),
    db.execute<{ id: string; tiers_id: string; le: string | Date; canal: "email" | "whatsapp"; objet: string | null; origine: string; statut: string }>(sql`
      select * from (
        select id, tiers_id, created_at as le, canal, objet, origine, statut,
          row_number() over (partition by tiers_id order by created_at desc) as rang
        from envois
        where organization_id = ${organizationId} and tiers_id is not null and deleted_at is null
      ) x
      where x.rang <= ${ENVOIS_PAR_CLIENT}
    `),
    db.execute<{ tiers_id: string; dernier: string | Date | null; prochain: string | Date | null }>(sql`
      with fuseau as (select coalesce(timezone, ${FUSEAU_SQL}) as tz from organizations where id = ${organizationId}),
      faits as (
        select tiers_id, date_echange as jour from echanges_clients
          where organization_id = ${organizationId} and deleted_at is null and tiers_id is not null and statut = 'realisee'
        union all
        select tiers_id, (created_at at time zone (select tz from fuseau))::date from envois
          where organization_id = ${organizationId} and tiers_id is not null and deleted_at is null
            and statut = 'envoye' and origine <> 'campagne'
        union all
        select p.tiers_id, ap.date_prevue from actions_prospection ap
          join prospects p on p.id = ap.prospect_id
          where ap.organization_id = ${organizationId} and ap.deleted_at is null and ap.statut = 'realisee'
            and p.tiers_id is not null and p.deleted_at is null
      ),
      prevus as (
        select tiers_id, min(date_echange) as prochain from echanges_clients
          where organization_id = ${organizationId} and deleted_at is null and tiers_id is not null and statut = 'prevue'
          group by tiers_id
      ),
      derniers as (select tiers_id, max(jour) as dernier from faits group by tiers_id)
      select coalesce(d.tiers_id, p.tiers_id) as tiers_id, d.dernier, p.prochain
      from derniers d full outer join prevus p on p.tiers_id = d.tiers_id
    `),
    db
      .select({
        id: affaires.id,
        tiersId: affaires.tiersId,
        numero: affaires.numero,
        titre: affaires.titre,
        etape: affaires.etape,
        montant: affaires.montant,
        probabilite: affaires.probabilite,
        dateCloturePrevue: affaires.dateCloturePrevue,
      })
      .from(affaires)
      .where(and(eq(affaires.organizationId, organizationId), isNull(affaires.deletedAt), inArray(affaires.etape, ["decouverte", "proposition", "negociation"])))
      .orderBy(asc(affaires.dateCloturePrevue), asc(affaires.createdAt)),
  ]);

  const suivi = new Map<string, SuiviClient>();
  const de = (id: string): SuiviClient => {
    let s = suivi.get(id);
    if (!s) {
      s = { etiquettes: [], dernierContact: null, prochainSuivi: null, echanges: [], envois: [], affaires: [] };
      suivi.set(id, s);
    }
    return s;
  };
  for (const t of etiquettes) de(t.id).etiquettes = t.etiquettes ?? [];
  for (const e of echanges) {
    de(e.tiers_id).echanges.push({
      id: e.id,
      tiersId: e.tiers_id,
      affaireId: e.affaire_id,
      dateEchange: enJour(e.date_echange) ?? "",
      heure: e.heure,
      canal: e.canal,
      objet: e.objet,
      statut: e.statut,
      compteRendu: e.compte_rendu,
      responsable: e.responsable,
      auteur: e.auteur,
    });
  }
  for (const s of suivi.values()) {
    // Les suivis à faire d'abord, le plus proche en tête ; puis les faits, le plus récent en tête.
    s.echanges.sort((x, y) =>
      x.statut === "prevue" && y.statut === "prevue"
        ? x.dateEchange.localeCompare(y.dateEchange)
        : x.statut === "prevue"
          ? -1
          : y.statut === "prevue"
            ? 1
            : y.dateEchange.localeCompare(x.dateEchange),
    );
  }
  for (const e of envois) {
    de(e.tiers_id).envois.push({
      id: e.id,
      le: e.le instanceof Date ? e.le.toISOString() : String(e.le),
      canal: e.canal,
      objet: e.objet,
      origine: e.origine,
      statut: e.statut,
    });
  }
  for (const s of suivi.values()) s.envois.sort((x, y) => y.le.localeCompare(x.le));
  for (const c of contacts) {
    const s = de(c.tiers_id);
    s.dernierContact = enJour(c.dernier);
    s.prochainSuivi = enJour(c.prochain);
  }
  for (const a of ouvertes) {
    if (!a.tiersId) continue;
    de(a.tiersId).affaires.push({ ...a, etape: a.etape as Etape });
  }
  return suivi;
}

/** Toutes les étiquettes déjà utilisées, pour les proposer à la saisie et au filtre. */
export async function etiquettesUtilisees(organizationId: string): Promise<string[]> {
  const lignes = await db.execute<{ e: string }>(sql`
    select distinct unnest(etiquettes) as e from tiers
    where organization_id = ${organizationId} and deleted_at is null and est_client
    order by 1
  `);
  return lignes.map((l) => l.e);
}

export interface AffaireVue extends Affaire {
  client: string | null;
  clientCode: string | null;
  prospect: string | null;
  commercial: string | null;
  devisNumero: string | null;
  devisStatut: string | null;
}

/** Les affaires de l'entreprise ; la page filtre ce que la session voit. */
export async function listerAffaires(organizationId: string): Promise<AffaireVue[]> {
  const devis = sql`(select numero from pieces_commerciales where id = ${affaires.devisId})`;
  const statutDevis = sql`(select statut::text from pieces_commerciales where id = ${affaires.devisId})`;
  const lignes = await db
    .select({
      a: affaires,
      client: tiers.nom,
      clientCode: tiers.code,
      prospect: prospects.nom,
      commercial: sql<string | null>`case when ${commerciaux.id} is null then null else ${nomCommercial} end`,
      devisNumero: sql<string | null>`${devis}`,
      devisStatut: sql<string | null>`${statutDevis}`,
    })
    .from(affaires)
    .leftJoin(tiers, eq(tiers.id, affaires.tiersId))
    .leftJoin(prospects, eq(prospects.id, affaires.prospectId))
    .leftJoin(commerciaux, eq(commerciaux.id, affaires.commercialId))
    .leftJoin(employees, eq(employees.id, commerciaux.employeeId))
    .leftJoin(users, eq(users.id, commerciaux.userId))
    .where(and(eq(affaires.organizationId, organizationId), isNull(affaires.deletedAt)))
    .orderBy(asc(affaires.dateCloturePrevue), desc(affaires.montant), asc(affaires.createdAt));
  return lignes.map((l) => ({ ...l.a, client: l.client, clientCode: l.clientCode, prospect: l.prospect, commercial: l.commercial, devisNumero: l.devisNumero, devisStatut: l.devisStatut }));
}

export async function affaireDe(organizationId: string, id: string): Promise<Affaire | null> {
  const [a] = await db
    .select()
    .from(affaires)
    .where(and(eq(affaires.organizationId, organizationId), eq(affaires.id, id), isNull(affaires.deletedAt)));
  return a ?? null;
}

/** Les prospects encore ouverts, pour ouvrir une affaire avant qu'ils soient clients. */
export async function prospectsOuverts(organizationId: string) {
  return db
    .select({ id: prospects.id, nom: prospects.nom, commercialId: sql<string>`(select commercial_id from plans_prospection where id = ${prospects.planId})` })
    .from(prospects)
    .where(and(eq(prospects.organizationId, organizationId), isNull(prospects.deletedAt), inArray(prospects.statut, ["a_contacter", "en_discussion", "interesse"])))
    .orderBy(asc(prospects.nom));
}

/** Le statut de chaque prospect et son commercial : pour l'entonnoir de la prospection. */
export async function statutsProspects(organizationId: string): Promise<{ statut: string; commercialId: string; commercial: string }[]> {
  return db
    .select({ statut: prospects.statut, commercialId: plansProspection.commercialId, commercial: nomCommercial })
    .from(prospects)
    .innerJoin(plansProspection, eq(plansProspection.id, prospects.planId))
    .innerJoin(commerciaux, eq(commerciaux.id, plansProspection.commercialId))
    .leftJoin(employees, eq(employees.id, commerciaux.employeeId))
    .leftJoin(users, eq(users.id, commerciaux.userId))
    .where(and(eq(prospects.organizationId, organizationId), isNull(prospects.deletedAt), isNull(plansProspection.deletedAt)));
}

/** Les devis émis ou acceptés, pour en rattacher un à une affaire. */
export async function devisRattachables(organizationId: string) {
  return db
    .select({ id: piecesCommerciales.id, numero: piecesCommerciales.numero, clientId: piecesCommerciales.clientId, clientNom: piecesCommerciales.clientNom, totalTtc: piecesCommerciales.totalTtc })
    .from(piecesCommerciales)
    .where(
      and(
        eq(piecesCommerciales.organizationId, organizationId),
        eq(piecesCommerciales.nature, "devis"),
        inArray(piecesCommerciales.statut, ["emise", "acceptee", "convertie"]),
        isNull(piecesCommerciales.deletedAt),
      ),
    )
    .orderBy(desc(piecesCommerciales.datePiece));
}

export interface SuiviAFaire {
  id: string;
  tiersId: string;
  client: string;
  dateEchange: string;
  heure: string | null;
  canal: Canal;
  objet: string;
  responsableUserId: string | null;
  responsable: string | null;
}

/** Les suivis planifiés jusqu'à `jusquau` inclus : ceux du jour et ceux en retard. */
export async function suivisAFaire(organizationId: string, jusquau: string): Promise<SuiviAFaire[]> {
  const lignes = await db
    .select({
      id: echangesClients.id,
      tiersId: tiers.id,
      client: tiers.nom,
      dateEchange: echangesClients.dateEchange,
      heure: echangesClients.heure,
      canal: echangesClients.canal,
      objet: echangesClients.objet,
      responsableUserId: sql<string | null>`coalesce(${echangesClients.responsableUserId}, ${echangesClients.creePar})`,
      responsable: users.fullName,
    })
    .from(echangesClients)
    .innerJoin(tiers, eq(tiers.id, echangesClients.tiersId))
    .leftJoin(users, eq(users.id, sql`coalesce(${echangesClients.responsableUserId}, ${echangesClients.creePar})`))
    .where(
      and(
        eq(echangesClients.organizationId, organizationId),
        isNull(echangesClients.deletedAt),
        eq(echangesClients.statut, "prevue"),
        sql`${echangesClients.dateEchange} <= ${jusquau}`,
      ),
    )
    .orderBy(asc(echangesClients.dateEchange), asc(echangesClients.heure));
  return lignes.map((l) => ({ ...l, canal: l.canal as Canal }));
}

// ================================================================ écriture

async function exigerClient(organizationId: string, tiersId: string): Promise<{ id: string; nom: string }> {
  const [t] = await db
    .select({ id: tiers.id, nom: tiers.nom, estClient: tiers.estClient })
    .from(tiers)
    .where(and(eq(tiers.organizationId, organizationId), eq(tiers.id, tiersId), isNull(tiers.deletedAt)));
  if (!t || !t.estClient) throw new Error("Client introuvable.");
  return { id: t.id, nom: t.nom };
}

// ------------------------------------------------------------ étiquettes

export async function poserEtiquettesPour(organizationId: string, userId: string, tiersId: string, brut: string | readonly string[]): Promise<string[]> {
  const etiquettes = normaliserEtiquettes(brut);
  const [avant] = await db
    .select({ etiquettes: tiers.etiquettes })
    .from(tiers)
    .where(and(eq(tiers.organizationId, organizationId), eq(tiers.id, tiersId), isNull(tiers.deletedAt)));
  if (!avant) throw new Error("Client introuvable.");
  await db
    .update(tiers)
    .set({ etiquettes, updatedAt: new Date(), version: sql`${tiers.version} + 1` })
    .where(and(eq(tiers.organizationId, organizationId), eq(tiers.id, tiersId)));
  await tracerPour(organizationId, userId, { action: "tiers.etiquettes", entite: "tiers", entiteId: tiersId, avant: { etiquettes: avant.etiquettes }, apres: { etiquettes } });
  return etiquettes;
}

// -------------------------------------------------------------- échanges

export interface NouvelEchange {
  dateEchange: string;
  heure?: string | null;
  canal: string;
  objet: string;
  /** Fait : son compte rendu. Absent : un suivi planifié. */
  compteRendu?: string | null;
  affaireId?: string | null;
  /** Suivi planifié : qui doit le faire ; par défaut, son auteur. */
  responsableUserId?: string | null;
}

function valeursEchange(n: NouvelEchange) {
  if (!estDate(n.dateEchange)) throw new Error("Indiquez la date.");
  const heure = propre(n.heure, 5);
  if (heure && !HEURE.test(heure)) throw new Error("Heure invalide (HH:MM).");
  if (!estCanal(n.canal)) throw new Error("Choisissez le canal : visite, appel, WhatsApp…");
  const objet = propre(n.objet, 300);
  if (!objet) throw new Error("Dites l'objet : présentation, relance du devis, livraison…");
  return { dateEchange: n.dateEchange, heure, canal: n.canal, objet };
}

async function verifierAffaireDuClient(organizationId: string, affaireId: string | null | undefined, tiersId: string): Promise<string | null> {
  if (!affaireId) return null;
  const a = await affaireDe(organizationId, affaireId);
  if (!a || a.tiersId !== tiersId) throw new Error("Cette affaire n'est pas celle de ce client.");
  return a.id;
}

/** Note un échange fait (avec son compte rendu) sur la fiche d'un client. */
export async function noterEchangePour(organizationId: string, userId: string, tiersId: string, n: NouvelEchange, aujourdhui: string): Promise<{ id: string }> {
  const v = valeursEchange(n);
  if (v.dateEchange > aujourdhui) throw new Error("Un échange fait ne peut pas être daté de demain : planifiez plutôt un suivi.");
  const compteRendu = propre(n.compteRendu, 2000);
  if (!compteRendu) throw new Error("Rédigez le compte rendu : ce qui a été dit, ce qui est convenu.");
  await exigerClient(organizationId, tiersId);
  const affaireId = await verifierAffaireDuClient(organizationId, n.affaireId, tiersId);
  const id = newId();
  await db.insert(echangesClients).values({
    id,
    organizationId,
    tiersId,
    affaireId,
    ...v,
    statut: "realisee",
    compteRendu,
    realiseeLe: new Date(),
    realiseePar: userId,
    creePar: userId,
  });
  await tracerPour(organizationId, userId, { action: "crm.echange.noter", entite: "echange_client", entiteId: id, apres: { tiersId, canal: v.canal, objet: v.objet } });
  return { id };
}

/** Planifie un suivi : le jour venu, son responsable reçoit un rappel dans la cloche. */
export async function planifierSuiviPour(organizationId: string, userId: string, tiersId: string, n: NouvelEchange): Promise<{ id: string }> {
  const v = valeursEchange(n);
  await exigerClient(organizationId, tiersId);
  const affaireId = await verifierAffaireDuClient(organizationId, n.affaireId, tiersId);
  let responsable = userId;
  if (n.responsableUserId && n.responsableUserId !== userId) {
    const [u] = await db.execute<{ id: string }>(sql`
      select u.id from users u join memberships m on m.user_id = u.id
      where u.id = ${n.responsableUserId} and m.organization_id = ${organizationId} and m.status = 'actif'
    `);
    if (!u) throw new Error("Responsable introuvable.");
    responsable = u.id;
  }
  const id = newId();
  await db.insert(echangesClients).values({ id, organizationId, tiersId, affaireId, ...v, statut: "prevue", responsableUserId: responsable, creePar: userId });
  await tracerPour(organizationId, userId, { action: "crm.suivi.planifier", entite: "echange_client", entiteId: id, apres: { tiersId, dateEchange: v.dateEchange, objet: v.objet } });
  return { id };
}

async function echangePrevu(organizationId: string, echangeId: string) {
  const [e] = await db
    .select()
    .from(echangesClients)
    .where(and(eq(echangesClients.organizationId, organizationId), eq(echangesClients.id, echangeId), isNull(echangesClients.deletedAt)));
  if (!e) throw new Error("Suivi introuvable.");
  if (e.statut !== "prevue") throw new Error("Ce suivi n'est plus à faire.");
  return e;
}

/** Le suivi est fait : son compte rendu, et s'il y a lieu le suivant, dans la foulée. */
export async function realiserSuiviPour(
  organizationId: string,
  userId: string,
  echangeId: string,
  compteRendu: string,
  aujourdhui: string,
  suite?: NouvelEchange | null,
): Promise<void> {
  const texte = propre(compteRendu, 2000);
  if (!texte) throw new Error("Rédigez le compte rendu : ce qui a été dit, ce qui est convenu.");
  const prochain = suite ? valeursEchange(suite) : null;
  const e = await echangePrevu(organizationId, echangeId);
  await db.transaction(async (tx) => {
    const [fait] = await tx
      .update(echangesClients)
      .set({
        statut: "realisee",
        compteRendu: texte,
        // Fait plus tôt que prévu : daté du jour où il a eu lieu, pas d'une date à venir.
        dateEchange: e.dateEchange > aujourdhui ? aujourdhui : e.dateEchange,
        realiseeLe: new Date(),
        realiseePar: userId,
        updatedAt: new Date(),
        version: sql`${echangesClients.version} + 1`,
      })
      .where(and(eq(echangesClients.id, echangeId), eq(echangesClients.statut, "prevue")))
      .returning({ id: echangesClients.id });
    if (!fait) throw new Error("Ce suivi n'est plus à faire.");
    if (prochain) {
      await tx.insert(echangesClients).values({
        id: newId(),
        organizationId,
        tiersId: e.tiersId,
        repereId: e.repereId,
        projetId: e.projetId,
        interlocuteur: e.interlocuteur,
        metierInterlocuteur: e.metierInterlocuteur,
        affaireId: e.affaireId,
        ...prochain,
        statut: "prevue",
        responsableUserId: e.responsableUserId ?? userId,
        creePar: userId,
      });
    }
  });
  await tracerPour(organizationId, userId, { action: "crm.suivi.realiser", entite: "echange_client", entiteId: echangeId });
}

export async function annulerSuiviPour(organizationId: string, userId: string, echangeId: string): Promise<void> {
  const [modifie] = await db
    .update(echangesClients)
    .set({ statut: "annulee", updatedAt: new Date(), version: sql`${echangesClients.version} + 1` })
    .where(
      and(
        isNull(echangesClients.deletedAt),
        eq(echangesClients.organizationId, organizationId),
        eq(echangesClients.id, echangeId),
        eq(echangesClients.statut, "prevue"),
      ),
    )
    .returning({ id: echangesClients.id });
  if (!modifie) throw new Error("Ce suivi n'est plus à faire.");
  await tracerPour(organizationId, userId, { action: "crm.suivi.annuler", entite: "echange_client", entiteId: echangeId });
}

// --------------------------------------------------------------- affaires

export interface NouvelleAffaire {
  titre: string;
  tiersId?: string | null;
  prospectId?: string | null;
  commercialId?: string | null;
  montant: number;
  etape?: string;
  /** Absente : celle de l'étape. */
  probabilite?: number | null;
  dateCloturePrevue?: string | null;
  devisId?: string | null;
  notes?: string | null;
}

async function valeursAffaire(organizationId: string, n: NouvelleAffaire) {
  const titre = propre(n.titre, 160);
  if (!titre || titre.length < 3) throw new Error("Donnez un titre à l'affaire : « Équipement du siège », « Contrat d'entretien 2027 »…");
  if (!Number.isInteger(n.montant) || n.montant < 0) throw new Error("Le montant est un nombre entier de francs.");
  const etape = n.etape ?? "decouverte";
  if (!estEtape(etape) || !estOuverte(etape)) throw new Error("Une affaire s'ouvre en découverte, proposition ou négociation.");
  const probabilite = n.probabilite ?? PROBABILITE_ETAPE[etape];
  if (!Number.isInteger(probabilite) || probabilite < 0 || probabilite > 100) throw new Error("La probabilité est un pourcentage entier, de 0 à 100.");
  const date = propre(n.dateCloturePrevue, 10);
  if (date && !estDate(date)) throw new Error("Date de clôture prévue invalide.");

  let tiersId: string | null = null;
  let prospectId: string | null = null;
  if (n.tiersId) tiersId = (await exigerClient(organizationId, n.tiersId)).id;
  else if (n.prospectId) {
    const [p] = await db
      .select({ id: prospects.id, tiersId: prospects.tiersId })
      .from(prospects)
      .where(and(eq(prospects.organizationId, organizationId), eq(prospects.id, n.prospectId), isNull(prospects.deletedAt)));
    if (!p) throw new Error("Prospect introuvable.");
    prospectId = p.id;
    tiersId = p.tiersId;
  } else throw new Error("Choisissez le client, ou le prospect.");

  let commercialId: string | null = null;
  if (n.commercialId) {
    const [c] = await db
      .select({ id: commerciaux.id })
      .from(commerciaux)
      .where(and(eq(commerciaux.organizationId, organizationId), eq(commerciaux.id, n.commercialId), isNull(commerciaux.deletedAt)));
    if (!c) throw new Error("Commercial introuvable.");
    commercialId = c.id;
  }

  let devisId: string | null = null;
  if (n.devisId) {
    const [d] = await db
      .select({ id: piecesCommerciales.id, clientId: piecesCommerciales.clientId, nature: piecesCommerciales.nature })
      .from(piecesCommerciales)
      .where(and(eq(piecesCommerciales.organizationId, organizationId), eq(piecesCommerciales.id, n.devisId), isNull(piecesCommerciales.deletedAt)));
    if (!d || d.nature !== "devis") throw new Error("Devis introuvable.");
    if (d.clientId !== tiersId) throw new Error("Ce devis est adressé à un autre client.");
    devisId = d.id;
  }

  return { titre, tiersId, prospectId, commercialId, montant: n.montant, etape, probabilite, dateCloturePrevue: date, devisId, notes: propre(n.notes, 2000) };
}

export async function creerAffairePour(organizationId: string, userId: string, n: NouvelleAffaire, aujourdhui: string): Promise<{ id: string; numero: string }> {
  const v = await valeursAffaire(organizationId, n);
  const id = newId();
  const numero = await db.transaction(async (tx) => {
    const num = await prochainNumero(tx, organizationId, formatNumeroAffaire(Number(aujourdhui.slice(0, 4))));
    await tx.insert(affaires).values({ id, organizationId, numero: num, ...v, creePar: userId });
    return num;
  });
  await tracerPour(organizationId, userId, { action: "crm.affaire.creer", entite: "affaire", entiteId: id, apres: { numero, titre: v.titre, montant: v.montant } });
  return { id, numero };
}

/** Modifie une affaire en cours ; l'étape se change par `changerEtapePour`. */
export async function modifierAffairePour(organizationId: string, userId: string, affaireId: string, n: NouvelleAffaire): Promise<void> {
  const avant = await affaireDe(organizationId, affaireId);
  if (!avant) throw new Error("Affaire introuvable.");
  if (!estOuverte(avant.etape as Etape)) throw new Error("Cette affaire est close : rouvrez-la pour la modifier.");
  const v = await valeursAffaire(organizationId, { ...n, etape: avant.etape });
  await db
    .update(affaires)
    .set({ ...v, updatedAt: new Date(), version: sql`${affaires.version} + 1` })
    .where(and(eq(affaires.organizationId, organizationId), eq(affaires.id, affaireId)));
  await tracerPour(organizationId, userId, {
    action: "crm.affaire.modifier",
    entite: "affaire",
    entiteId: affaireId,
    avant: { titre: avant.titre, montant: avant.montant, probabilite: avant.probabilite, dateCloturePrevue: avant.dateCloturePrevue },
    apres: { titre: v.titre, montant: v.montant, probabilite: v.probabilite, dateCloturePrevue: v.dateCloturePrevue },
  });
}

/**
 * Fait avancer une affaire. Perdue : le motif est exigé. Gagnée : il faut un
 * client — un prospect gagné se convertit d'abord.
 */
export async function changerEtapePour(organizationId: string, userId: string, affaireId: string, vers: string, motifPerte?: string | null): Promise<Etape> {
  if (!estEtape(vers)) throw new Error("Étape inconnue.");
  const a = await affaireDe(organizationId, affaireId);
  if (!a) throw new Error("Affaire introuvable.");
  const de = a.etape as Etape;
  if (de === vers) return vers;
  if (!passageEtapePermis(de, vers)) throw new Error(de === "gagnee" ? "Une affaire gagnée est close : la suite se passe dans les factures." : "Cette affaire ne peut pas prendre cette étape.");
  const motif = propre(motifPerte, 500);
  if (vers === "perdue" && !motif) throw new Error("Dites pourquoi l'affaire est perdue : prix, délai, concurrent, projet abandonné…");
  if (vers === "gagnee" && !a.tiersId) throw new Error("Ce prospect n'est pas encore client : passez-le « Devenu client » dans la prospection, puis marquez l'affaire gagnée.");
  const [modifie] = await db
    .update(affaires)
    .set({
      etape: vers,
      probabilite: probabiliteApres(vers, a.probabilite),
      motifPerte: vers === "perdue" ? motif : null,
      closeLe: estOuverte(vers) ? null : new Date(),
      updatedAt: new Date(),
      version: sql`${affaires.version} + 1`,
    })
    .where(and(eq(affaires.organizationId, organizationId), eq(affaires.id, affaireId), eq(affaires.etape, de), isNull(affaires.deletedAt)))
    .returning({ id: affaires.id });
  if (!modifie) throw new Error("L'affaire a changé entre-temps : rechargez la page.");
  await tracerPour(organizationId, userId, { action: "crm.affaire.etape", entite: "affaire", entiteId: affaireId, avant: { etape: de }, apres: { etape: vers, motif } });
  return vers;
}

/** Une affaire saisie par erreur part à la corbeille ; ses échanges restent sur la fiche du client. */
export async function supprimerAffairePour(organizationId: string, userId: string, affaireId: string): Promise<void> {
  const [modifie] = await db
    .update(affaires)
    .set({ deletedAt: new Date(), updatedAt: new Date(), version: sql`${affaires.version} + 1` })
    .where(and(eq(affaires.organizationId, organizationId), eq(affaires.id, affaireId), isNull(affaires.deletedAt)))
    .returning({ numero: affaires.numero });
  if (!modifie) throw new Error("Affaire introuvable.");
  await tracerPour(organizationId, userId, { action: "crm.affaire.supprimer", entite: "affaire", entiteId: affaireId, avant: { numero: modifie.numero } });
}

/** Membres actifs, pour désigner qui fait un suivi. */
export { membresActifs } from "@/modules/projets/requetes";
