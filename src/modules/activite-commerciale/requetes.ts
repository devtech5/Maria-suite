import "server-only";

import { and, asc, desc, eq, isNull, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { newId } from "@/lib/ids";
import { prochainNumero } from "@/lib/sequences";
import { commerciaux } from "@/modules/commerciaux/schema";
import { notifier } from "@/modules/communication/notifications";
import { ETAPES_OUVERTES, limiteRelanceDevis, type StatutEchange } from "@/modules/crm/regles";
import { creerAffairePour } from "@/modules/crm/requetes";
import { affaires, echangesClients } from "@/modules/crm/schema";
import { piecesCommerciales } from "@/modules/facturation/schema";
import { employees } from "@/modules/personnes/schema";
import { creerProjetDans } from "@/modules/projets/creation";
import { projets } from "@/modules/projets/schema";
import { HEURE, estCanal, estDate, type Canal } from "@/modules/prospection/regles";
import { ajouterJours } from "@/modules/taches/rapports-regles";
import { creerTiersPour } from "@/modules/tiers/creation";
import { METIERS_BTP, PRESCRIPTEURS } from "@/modules/tiers/informations";
import { tiers } from "@/modules/tiers/schema";

import {
  FEUILLE_DE_ROUTE,
  OBJECTIFS_DEPART,
  PIECES_PASSATION,
  estLundi,
  estSource,
  estStade,
  finSemaine,
  reperageOuvert,
  type Chiffres,
  type Objectifs,
  type PiecePassation,
} from "./regles";
import { chantiersReperes, objectifsCommerciaux, parcoursIntegration, passationsChantier, rapportsCommerciaux, type ChantierRepere, type ParcoursIntegration, type PassationChantier, type RapportCommercial } from "./schema";
import { FUSEAU_SQL } from "@/lib/fuseau-sql";

const propre = (v: string | null | undefined, max = 500): string | null => {
  const t = (v ?? "").trim();
  return t ? t.slice(0, max) : null;
};
const enJour = (v: string | Date): string => (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);
const maintenant = () => new Date();

/** Nom du commercial : celui de sa fiche collaborateur, sinon du compte, sinon saisi. */
const nomCommercial = sql<string>`coalesce(${employees.nom}, ${users.fullName}, ${commerciaux.nom})`;

// --------------------------------------------------------------- commerciaux

export interface CommercialSuivi {
  id: string;
  nom: string;
  userId: string | null;
}

/** Les commerciaux de l'entreprise qui ont un compte : ceux dont l'activité se suit et qui rendent compte. */
export async function commerciauxSuivis(organizationId: string): Promise<CommercialSuivi[]> {
  return db
    .select({ id: commerciaux.id, nom: nomCommercial, userId: commerciaux.userId })
    .from(commerciaux)
    .innerJoin(users, eq(users.id, commerciaux.userId))
    .leftJoin(employees, eq(employees.id, commerciaux.employeeId))
    .where(and(eq(commerciaux.organizationId, organizationId), eq(commerciaux.actif, true), isNull(commerciaux.deletedAt)))
    .orderBy(nomCommercial);
}

// ------------------------------------------------------------------ chiffres

/** L'activité d'un commercial du `du` au `au` inclus, lue dans les échanges, la prospection, les affaires et les pièces. */
export async function chiffresPeriode(organizationId: string, c: Pick<CommercialSuivi, "id" | "userId">, du: string, au: string): Promise<Chiffres> {
  const prescripteurs = sql.join(PRESCRIPTEURS.map((m) => sql`${m}`), sql`, `);
  const ouvertes = sql.join(ETAPES_OUVERTES.map((e) => sql`${e}`), sql`, `);
  const devis = sql`p.organization_id = ${organizationId} and p.commercial_id = ${c.id} and p.deleted_at is null and p.nature = 'devis' and p.statut not in ('brouillon', 'annulee')`;
  const limite = limiteRelanceDevis(au);
  const [l] = await db.execute<Record<string, string | number | null>>(sql`
    with fuseau as (select coalesce(timezone, ${FUSEAU_SQL}) as tz from organizations where id = ${organizationId}),
    faits as (
      select e.canal, coalesce(e.metier_interlocuteur, t.informations->>'metierBtp') as metier
        from echanges_clients e left join tiers t on t.id = e.tiers_id
        where e.organization_id = ${organizationId} and e.deleted_at is null and e.statut = 'realisee'
          and e.realisee_par = ${c.userId}::uuid and e.date_echange between ${du}::date and ${au}::date
      union all
      select a.canal, null from actions_prospection a
        where a.organization_id = ${organizationId} and a.deleted_at is null and a.statut = 'realisee'
          and a.realisee_par = ${c.userId}::uuid
          and (a.realisee_le at time zone (select tz from fuseau))::date between ${du}::date and ${au}::date
    )
    select
      (select count(*) from faits where canal = 'visite_chantier') as visites,
      (select count(*) from faits where canal in ('rendez_vous', 'visite', 'demonstration')) as rdv,
      (select count(*) from faits where canal in ('rendez_vous', 'visite', 'demonstration') and metier in (${prescripteurs})) as rdv_prescripteurs,
      (select count(*) from faits where canal = 'appel') as appels,
      (select count(*) from prospects x join plans_prospection pl on pl.id = x.plan_id
        where x.organization_id = ${organizationId} and x.deleted_at is null and pl.commercial_id = ${c.id}
          and (x.created_at at time zone (select tz from fuseau))::date between ${du}::date and ${au}::date) as prospects,
      (select count(*) from chantiers_reperes r
        where r.organization_id = ${organizationId} and r.deleted_at is null and r.commercial_id = ${c.id}
          and r.repere_le between ${du}::date and ${au}::date)
      + (select count(*) from affaires a
        where a.organization_id = ${organizationId} and a.deleted_at is null and a.commercial_id = ${c.id}
          and (a.created_at at time zone (select tz from fuseau))::date between ${du}::date and ${au}::date
          and not exists (select 1 from chantiers_reperes r where r.affaire_id = a.id)) as opportunites,
      (select count(*) from pieces_commerciales p where ${devis} and p.date_piece between ${du}::date and ${au}::date) as devis,
      (select coalesce(sum(p.total_ht), 0) from pieces_commerciales p where ${devis} and p.date_piece between ${du}::date and ${au}::date) as devis_ht,
      (select floor(avg(extract(epoch from (p.emise_le - a.created_at)) / 3600))
        from pieces_commerciales p join affaires a on a.devis_id = p.id
        where ${devis} and a.deleted_at is null and p.emise_le >= a.created_at and p.date_piece between ${du}::date and ${au}::date) as delai_offre,
      (select count(*) from affaires a where a.organization_id = ${organizationId} and a.deleted_at is null and a.commercial_id = ${c.id}
        and a.etape = 'gagnee' and (a.close_le at time zone (select tz from fuseau))::date between ${du}::date and ${au}::date) as gagnees,
      (select coalesce(sum(a.montant), 0) from affaires a where a.organization_id = ${organizationId} and a.deleted_at is null and a.commercial_id = ${c.id}
        and a.etape = 'gagnee' and (a.close_le at time zone (select tz from fuseau))::date between ${du}::date and ${au}::date) as gagne,
      (select coalesce(sum(p.total_ht - p.avoirs_partiels_ht), 0) from pieces_commerciales p where p.organization_id = ${organizationId} and p.commercial_id = ${c.id}
        and p.deleted_at is null and p.nature = 'facture' and p.statut not in ('brouillon', 'annulee') and p.date_piece between ${du}::date and ${au}::date) as ventes,
      (select coalesce(sum(r.montant), 0) from reglements_piece r join pieces_commerciales p on p.id = r.piece_id
        where r.organization_id = ${organizationId} and p.commercial_id = ${c.id} and r.deleted_at is null and r.annule_le is null
          and r.date_reglement between ${du}::date and ${au}::date) as encaissements,
      (select count(*) from affaires a where a.organization_id = ${organizationId} and a.deleted_at is null and a.commercial_id = ${c.id} and a.etape in (${ouvertes})) as pipeline_n,
      (select coalesce(sum(a.montant), 0) from affaires a where a.organization_id = ${organizationId} and a.deleted_at is null and a.commercial_id = ${c.id} and a.etape in (${ouvertes})) as pipeline,
      (select count(*) from pieces_commerciales p where ${devis} and p.statut = 'emise' and p.date_piece <= ${limite}::date
        and (p.derniere_relance_le is null or p.derniere_relance_le::date <= ${limite}::date)) as a_relancer,
      (select floor(count(*) filter (where p.statut in ('acceptee', 'convertie')) * 100.0 / nullif(count(*), 0))
        from pieces_commerciales p where ${devis} and p.date_piece between ${ajouterJours(au, -89)}::date and ${au}::date) as taux
  `);
  const n = (cle: string) => Number(l[cle] ?? 0);
  const nul = (cle: string) => (l[cle] === null || l[cle] === undefined ? null : Number(l[cle]));
  return {
    visitesChantier: n("visites"),
    rendezVous: n("rdv"),
    rdvPrescripteurs: n("rdv_prescripteurs"),
    appels: n("appels"),
    nouveauxProspects: n("prospects"),
    opportunites: n("opportunites"),
    devis: n("devis"),
    devisMontantHt: n("devis_ht"),
    delaiOffreHeures: nul("delai_offre"),
    affairesGagnees: n("gagnees"),
    montantGagne: n("gagne"),
    ventesHt: n("ventes"),
    encaissements: n("encaissements"),
    pipelineAffaires: n("pipeline_n"),
    pipelineMontant: n("pipeline"),
    devisARelancer: n("a_relancer"),
    tauxTransformation: nul("taux"),
  };
}

export const chiffresSemaine = (organizationId: string, c: Pick<CommercialSuivi, "id" | "userId">, lundi: string) => chiffresPeriode(organizationId, c, lundi, finSemaine(lundi));

// ----------------------------------------------------------------- objectifs

export interface ObjectifsEnVigueur {
  objectifs: Objectifs;
  /** Nul : la Gérance n'a rien fixé, ce sont ceux de la feuille de route. */
  depuis: string | null;
}

export async function objectifsDe(organizationId: string, commercialId: string, lundi: string): Promise<ObjectifsEnVigueur> {
  const [o] = await db
    .select()
    .from(objectifsCommerciaux)
    .where(and(eq(objectifsCommerciaux.organizationId, organizationId), eq(objectifsCommerciaux.commercialId, commercialId), isNull(objectifsCommerciaux.deletedAt), lte(objectifsCommerciaux.aPartirDu, lundi)))
    .orderBy(desc(objectifsCommerciaux.aPartirDu))
    .limit(1);
  return o ? { objectifs: { ...OBJECTIFS_DEPART, ...o.objectifs }, depuis: o.aPartirDu } : { objectifs: OBJECTIFS_DEPART, depuis: null };
}

async function exigerCommercial(organizationId: string, id: string | null): Promise<CommercialSuivi> {
  const c = id ? (await commerciauxSuivis(organizationId)).find((x) => x.id === id) : undefined;
  if (!c) throw new Error("Commercial introuvable, ou sans compte pour ouvrir l'application.");
  return c;
}

/** Fixe les objectifs hebdomadaires d'un commercial à partir d'une semaine ; il en est prévenu. */
export async function fixerObjectifsPour(organizationId: string, userId: string, commercialId: string, lundi: string, objectifs: Objectifs): Promise<string> {
  if (!estLundi(lundi)) throw new Error("Les objectifs prennent effet un lundi.");
  const c = await exigerCommercial(organizationId, commercialId);
  await db
    .insert(objectifsCommerciaux)
    .values({ id: newId(), organizationId, commercialId, aPartirDu: lundi, objectifs, fixeParUserId: userId })
    .onConflictDoUpdate({
      target: [objectifsCommerciaux.commercialId, objectifsCommerciaux.aPartirDu],
      set: { objectifs, fixeParUserId: userId, deletedAt: null, updatedAt: maintenant(), version: sql`${objectifsCommerciaux.version} + 1` },
    });
  await tracerPour(organizationId, userId, { action: "commercial.objectifs.fixer", entite: "commercial", entiteId: commercialId, apres: { lundi, ...objectifs } });
  if (c.userId && c.userId !== userId) {
    await notifier(organizationId, [c.userId], {
      categorie: "crm",
      titre: "🎯 Vos objectifs de la semaine sont fixés",
      corps: `${objectifs.visitesChantier} visites de chantier, ${objectifs.rendezVous} rendez-vous, ${objectifs.appels} appels, ${objectifs.devis} devis.`,
      lien: "/commercial/activite",
    });
  }
  return c.nom;
}

// ------------------------------------------------------------------- journal

export interface LigneJournal {
  id: string;
  origine: "echange" | "prospection";
  jour: string;
  heure: string | null;
  canal: Canal;
  objet: string;
  statut: StatutEchange;
  compteRendu: string | null;
  /** Client, prospect, chantier ou personne rencontrée. */
  avec: string;
  metier: string | null;
  lien: string | null;
}

/** Le journal d'activité d'un compte : ce qu'il a fait et ce qu'il a prévu sur la période, échanges et prospection réunis. */
export async function journalDe(organizationId: string, userId: string, du: string, au: string): Promise<LigneJournal[]> {
  const lignes = await db.execute<{
    id: string;
    origine: "echange" | "prospection";
    jour: string | Date;
    heure: string | null;
    canal: Canal;
    objet: string;
    statut: StatutEchange;
    compte_rendu: string | null;
    client: string | null;
    chantier: string | null;
    projet: string | null;
    interlocuteur: string | null;
    metier: string | null;
    plan_id: string | null;
  }>(sql`
    select e.id, 'echange' as origine, e.date_echange as jour, e.heure, e.canal, e.objet, e.statut, e.compte_rendu,
      t.nom as client, r.intitule as chantier, p.nom as projet, e.interlocuteur,
      coalesce(e.metier_interlocuteur, t.informations->>'metierBtp') as metier, null::uuid as plan_id
    from echanges_clients e
      left join tiers t on t.id = e.tiers_id
      left join chantiers_reperes r on r.id = e.repere_id
      left join projets p on p.id = e.projet_id
    where e.organization_id = ${organizationId} and e.deleted_at is null and e.statut <> 'annulee'
      and e.date_echange between ${du}::date and ${au}::date
      and case when e.statut = 'realisee' then e.realisee_par else coalesce(e.responsable_user_id, e.cree_par) end = ${userId}
    union all
    select a.id, 'prospection', case when a.statut = 'realisee' then (a.realisee_le at time zone coalesce(o.timezone, ${FUSEAU_SQL}))::date else a.date_prevue end,
      a.heure, a.canal, a.objet, a.statut, a.compte_rendu, x.nom, null, null, x.contact, null, x.plan_id
    from actions_prospection a
      join organizations o on o.id = a.organization_id
      join prospects x on x.id = a.prospect_id
      join plans_prospection pl on pl.id = x.plan_id
      left join commerciaux c on c.id = pl.commercial_id
    where a.organization_id = ${organizationId} and a.deleted_at is null and x.deleted_at is null and a.statut <> 'annulee'
      and case when a.statut = 'realisee' then a.realisee_par else coalesce(c.user_id, a.cree_par) end = ${userId}
      and case when a.statut = 'realisee' then (a.realisee_le at time zone coalesce(o.timezone, ${FUSEAU_SQL}))::date else a.date_prevue end between ${du}::date and ${au}::date
    order by jour desc, heure desc nulls last
  `);
  return lignes.map((l) => ({
    id: l.id,
    origine: l.origine,
    jour: enJour(l.jour),
    heure: l.heure,
    canal: l.canal,
    objet: l.objet,
    statut: l.statut,
    compteRendu: l.compte_rendu,
    avec: [l.chantier ?? l.projet ?? l.client, l.chantier || l.projet ? l.client : null, l.interlocuteur].filter(Boolean).join(" · ") || "Rencontre",
    metier: l.metier,
    lien: l.plan_id ? `/commercial/prospection/${l.plan_id}` : l.client && !l.chantier ? `/commercial?q=${encodeURIComponent(l.client)}` : null,
  }));
}

export interface NouvelleActivite {
  jour: string;
  heure?: string | null;
  canal: string;
  objet: string;
  /** Fait : le compte rendu. Vide : l'activité est prévue. */
  compteRendu?: string | null;
  tiersId?: string | null;
  repereId?: string | null;
  projetId?: string | null;
  interlocuteur?: string | null;
  metier?: string | null;
}

/**
 * Note une activité au journal : appel, rendez-vous, visite de chantier, salon.
 * Avec compte rendu elle est faite ; sans, elle est prévue et se rappelle dans
 * la cloche le jour venu.
 */
export async function noterActivitePour(organizationId: string, userId: string, n: NouvelleActivite, aujourdhui: string): Promise<{ id: string; faite: boolean }> {
  if (!estDate(n.jour)) throw new Error("Indiquez la date.");
  const heure = propre(n.heure, 5);
  if (heure && !HEURE.test(heure)) throw new Error("Heure invalide (HH:MM).");
  if (!estCanal(n.canal)) throw new Error("Choisissez le type d'activité.");
  const objet = propre(n.objet, 300);
  if (!objet) throw new Error("Dites l'objet : prise de contact, relevé technique, négociation…");
  const compteRendu = propre(n.compteRendu, 2000);
  if (compteRendu && n.jour > aujourdhui) throw new Error("Une activité à venir n'a pas encore de compte rendu : laissez-le vide, elle sera prévue.");
  if (!compteRendu && n.jour < aujourdhui) throw new Error("Rédigez le compte rendu : ce qui a été vu, dit et convenu.");
  const metier = propre(n.metier, 60);
  if (metier && !(METIERS_BTP as readonly string[]).includes(metier)) throw new Error("Métier inconnu.");
  const interlocuteur = propre(n.interlocuteur, 160);

  const existe = async (table: typeof tiers | typeof chantiersReperes | typeof projets, id: string | null | undefined, quoi: string) => {
    if (!id) return null;
    const [l] = await db.select({ id: table.id }).from(table).where(and(eq(table.organizationId, organizationId), eq(table.id, id), isNull(table.deletedAt)));
    if (!l) throw new Error(`${quoi} introuvable.`);
    return l.id;
  };
  const [tiersId, repereId, projetId] = await Promise.all([existe(tiers, n.tiersId, "Client"), existe(chantiersReperes, n.repereId, "Chantier repéré"), existe(projets, n.projetId, "Chantier")]);
  if (!tiersId && !repereId && !projetId && !interlocuteur) throw new Error("Dites avec qui, ou sur quel chantier.");
  if (n.canal === "visite_chantier" && !repereId && !projetId) throw new Error("Choisissez le chantier visité : un chantier en cours, ou un chantier repéré.");

  const id = newId();
  const faite = compteRendu !== null;
  await db.insert(echangesClients).values({
    id,
    organizationId,
    tiersId,
    repereId,
    projetId,
    interlocuteur,
    metierInterlocuteur: metier,
    dateEchange: n.jour,
    heure,
    canal: n.canal,
    objet,
    statut: faite ? "realisee" : "prevue",
    compteRendu,
    responsableUserId: faite ? null : userId,
    realiseeLe: faite ? maintenant() : null,
    realiseePar: faite ? userId : null,
    creePar: userId,
  });
  await tracerPour(organizationId, userId, { action: "commercial.activite.noter", entite: "echange_client", entiteId: id, apres: { canal: n.canal, objet, faite } });
  return { id, faite };
}

/** De quoi remplir le formulaire du journal. */
export async function optionsJournal(organizationId: string) {
  const [clients, chantiers, reperes] = await Promise.all([
    db.select({ id: tiers.id, nom: tiers.nom }).from(tiers).where(and(eq(tiers.organizationId, organizationId), eq(tiers.estClient, true), eq(tiers.actif, true), isNull(tiers.deletedAt))).orderBy(asc(tiers.nom)),
    db
      .select({ id: projets.id, nom: projets.nom })
      .from(projets)
      .where(and(eq(projets.organizationId, organizationId), isNull(projets.deletedAt), sql`${projets.statut} <> 'annule'`))
      .orderBy(asc(projets.nom)),
    db
      .select({ id: chantiersReperes.id, nom: chantiersReperes.intitule, commercialId: chantiersReperes.commercialId })
      .from(chantiersReperes)
      .where(and(eq(chantiersReperes.organizationId, organizationId), isNull(chantiersReperes.deletedAt), sql`${chantiersReperes.statut} <> 'ecarte'`))
      .orderBy(asc(chantiersReperes.intitule)),
  ]);
  return { clients, chantiers, reperes };
}

// -------------------------------------------------------------------- veille

export type RepereVu = ChantierRepere & { commercial: string | null; affaireNumero: string | null };

export async function listerReperes(organizationId: string): Promise<RepereVu[]> {
  const lignes = await db
    .select({ r: chantiersReperes, commercial: sql<string | null>`case when ${commerciaux.id} is null then null else ${nomCommercial} end`, affaireNumero: affaires.numero })
    .from(chantiersReperes)
    .leftJoin(commerciaux, eq(commerciaux.id, chantiersReperes.commercialId))
    .leftJoin(employees, eq(employees.id, commerciaux.employeeId))
    .leftJoin(users, eq(users.id, commerciaux.userId))
    .leftJoin(affaires, eq(affaires.id, chantiersReperes.affaireId))
    .where(and(eq(chantiersReperes.organizationId, organizationId), isNull(chantiersReperes.deletedAt)))
    .orderBy(asc(chantiersReperes.dateLimite), desc(chantiersReperes.repereLe), desc(chantiersReperes.createdAt));
  return lignes.map((l) => ({ ...l.r, commercial: l.commercial, affaireNumero: l.affaireNumero }));
}

export async function repereDe(organizationId: string, id: string): Promise<ChantierRepere | null> {
  const [r] = await db.select().from(chantiersReperes).where(and(eq(chantiersReperes.organizationId, organizationId), eq(chantiersReperes.id, id), isNull(chantiersReperes.deletedAt)));
  return r ?? null;
}

export interface SaisieRepere {
  intitule: string;
  source: string;
  reference?: string | null;
  lieu?: string | null;
  stade: string;
  maitreOuvrage?: string | null;
  telephone?: string | null;
  prescripteur?: string | null;
  montantEstime: number;
  dateLimite?: string | null;
  repereLe: string;
  commercialId: string | null;
  notes?: string | null;
}

function valeursRepere(n: SaisieRepere, aujourdhui: string) {
  const intitule = propre(n.intitule, 200);
  if (!intitule || intitule.length < 3) throw new Error("Nommez le chantier : « Immeuble R+4 à Cocody », « Extension d'école »…");
  if (!estSource(n.source)) throw new Error("Dites d'où vient l'information.");
  if (!estStade(n.stade)) throw new Error("Choisissez le stade du chantier.");
  if (!Number.isInteger(n.montantEstime) || n.montantEstime < 0) throw new Error("Le montant estimé est un nombre entier de francs.");
  if (!estDate(n.repereLe) || n.repereLe > aujourdhui) throw new Error("La date de repérage est aujourd'hui ou avant.");
  const dateLimite = propre(n.dateLimite, 10);
  if (dateLimite && !estDate(dateLimite)) throw new Error("Date limite invalide.");
  return {
    intitule,
    source: n.source,
    reference: propre(n.reference, 120),
    lieu: propre(n.lieu, 200),
    stade: n.stade,
    maitreOuvrage: propre(n.maitreOuvrage, 160),
    telephone: propre(n.telephone, 40),
    prescripteur: propre(n.prescripteur, 160),
    montantEstime: n.montantEstime,
    dateLimite,
    repereLe: n.repereLe,
    commercialId: n.commercialId,
    notes: propre(n.notes, 2000),
  };
}

async function verifierCommercial(organizationId: string, id: string | null) {
  if (!id) return;
  const [c] = await db.select({ id: commerciaux.id }).from(commerciaux).where(and(eq(commerciaux.organizationId, organizationId), eq(commerciaux.id, id), isNull(commerciaux.deletedAt)));
  if (!c) throw new Error("Commercial introuvable.");
}

export async function repererChantierPour(organizationId: string, userId: string, n: SaisieRepere, aujourdhui: string): Promise<{ id: string; numero: string }> {
  const v = valeursRepere(n, aujourdhui);
  await verifierCommercial(organizationId, v.commercialId);
  const id = newId();
  const annee = aujourdhui.slice(0, 4);
  const numero = await db.transaction(async (tx) => {
    const num = await prochainNumero(tx, organizationId, { cle: "chantier_repere", prefix: `REP-${annee}-`, padding: 5, periode: annee });
    await tx.insert(chantiersReperes).values({ id, organizationId, numero: num, ...v, creePar: userId });
    return num;
  });
  await tracerPour(organizationId, userId, { action: "commercial.repere.creer", entite: "chantier_repere", entiteId: id, apres: { numero, intitule: v.intitule, source: v.source } });
  return { id, numero };
}

async function repereOuvert(organizationId: string, id: string): Promise<ChantierRepere> {
  const r = await repereDe(organizationId, id);
  if (!r) throw new Error("Chantier repéré introuvable.");
  if (!reperageOuvert(r.statut)) throw new Error("Ce chantier repéré est déjà traité.");
  return r;
}

async function changerRepere(organizationId: string, userId: string, r: ChantierRepere, valeurs: Partial<typeof chantiersReperes.$inferInsert>, action: string) {
  const [fait] = await db
    .update(chantiersReperes)
    .set({ ...valeurs, updatedAt: maintenant(), version: r.version + 1 })
    .where(and(eq(chantiersReperes.organizationId, organizationId), eq(chantiersReperes.id, r.id), eq(chantiersReperes.version, r.version)))
    .returning({ id: chantiersReperes.id });
  if (!fait) throw new Error("Ce chantier a changé entre-temps : rechargez la page.");
  await tracerPour(organizationId, userId, { action: `commercial.repere.${action}`, entite: "chantier_repere", entiteId: r.id, avant: { statut: r.statut }, apres: valeurs });
}

export async function modifierReperePour(organizationId: string, userId: string, id: string, n: SaisieRepere, aujourdhui: string): Promise<void> {
  const r = await repereOuvert(organizationId, id);
  const v = valeursRepere(n, aujourdhui);
  await verifierCommercial(organizationId, v.commercialId);
  await changerRepere(organizationId, userId, r, v, "modifier");
}

export async function qualifierReperePour(organizationId: string, userId: string, id: string): Promise<void> {
  const r = await repereOuvert(organizationId, id);
  await changerRepere(organizationId, userId, r, { statut: "qualifie" }, "qualifier");
}

export async function ecarterReperePour(organizationId: string, userId: string, id: string, motif: string): Promise<void> {
  const m = propre(motif, 500);
  if (!m) throw new Error("Dites pourquoi : hors zone, déjà attribué, trop petit, délai passé…");
  await changerRepere(organizationId, userId, await repereOuvert(organizationId, id), { statut: "ecarte", motifEcart: m }, "ecarter");
}

export async function rouvrirReperePour(organizationId: string, userId: string, id: string): Promise<void> {
  const r = await repereDe(organizationId, id);
  if (!r || r.statut !== "ecarte") throw new Error("Seul un chantier écarté se rouvre.");
  await changerRepere(organizationId, userId, r, { statut: "a_qualifier", motifEcart: null }, "rouvrir");
}

/**
 * Le chantier repéré devient une affaire du pipeline. Son client : une fiche
 * existante, ou celle qu'on crée au nom du maître d'ouvrage.
 */
export async function convertirReperePour(
  organizationId: string,
  userId: string,
  id: string,
  pour: { tiersId: string | null; creerClient: boolean },
  aujourdhui: string,
): Promise<{ affaireId: string; numero: string }> {
  const r = await repereOuvert(organizationId, id);
  let tiersId = pour.tiersId;
  if (!tiersId) {
    if (!r.maitreOuvrage) throw new Error("Renseignez d'abord le maître d'ouvrage, ou choisissez un client existant.");
    if (!pour.creerClient) throw new Error("Créer une fiche client demande le droit « Gérer les tiers » : choisissez un client existant.");
  }
  // Réservé d'abord : deux clics ne créent ni deux clients ni deux affaires.
  await changerRepere(organizationId, userId, r, { statut: "converti" }, "convertir");
  try {
    if (!tiersId) tiersId = (await creerTiersPour(organizationId, { nom: r.maitreOuvrage as string, nature: "entreprise", estClient: true, telephone: r.telephone, ville: r.lieu, secteur: "BTP" }, userId)).id;
    const a = await creerAffairePour(
      organizationId,
      userId,
      { titre: r.intitule.slice(0, 160), tiersId, commercialId: r.commercialId, montant: r.montantEstime, dateCloturePrevue: r.dateLimite && r.dateLimite >= aujourdhui ? r.dateLimite : null, notes: [`Repéré : ${r.numero}${r.reference ? `, ${r.reference}` : ""}.`, r.notes].filter(Boolean).join("\n") },
      aujourdhui,
    );
    await db.update(chantiersReperes).set({ affaireId: a.id }).where(eq(chantiersReperes.id, r.id));
    return { affaireId: a.id, numero: a.numero };
  } catch (erreur) {
    await db.update(chantiersReperes).set({ statut: r.statut }).where(eq(chantiersReperes.id, r.id));
    throw erreur;
  }
}

// ------------------------------------------------------------------- rapport

export type RapportVu = RapportCommercial & { commercial: string; commercialUserId: string | null; vuPar: string | null };

const lireRapports = (organizationId: string, ...conditions: Parameters<typeof and>) =>
  db
    .select({
      r: rapportsCommerciaux,
      commercial: nomCommercial,
      commercialUserId: commerciaux.userId,
      vuPar: sql<string | null>`(select full_name from users v where v.id = ${rapportsCommerciaux.vuParUserId})`,
    })
    .from(rapportsCommerciaux)
    .innerJoin(commerciaux, eq(commerciaux.id, rapportsCommerciaux.commercialId))
    .leftJoin(employees, eq(employees.id, commerciaux.employeeId))
    .leftJoin(users, eq(users.id, commerciaux.userId))
    .where(and(eq(rapportsCommerciaux.organizationId, organizationId), isNull(rapportsCommerciaux.deletedAt), ...conditions))
    .orderBy(desc(rapportsCommerciaux.semaine), nomCommercial);

const enVue = (l: Awaited<ReturnType<typeof lireRapports>>[number]): RapportVu => ({ ...l.r, commercial: l.commercial, commercialUserId: l.commercialUserId, vuPar: l.vuPar });

/** Les rapports transmis, du plus récent au plus ancien ; `commercialId` : les siens seulement. */
export async function rapportsTransmis(organizationId: string, commercialId: string | null, limite = 60): Promise<RapportVu[]> {
  return (await lireRapports(organizationId, sql`${rapportsCommerciaux.statut} <> 'brouillon'`, commercialId ? eq(rapportsCommerciaux.commercialId, commercialId) : undefined).limit(limite)).map(enVue);
}

export async function rapportParId(organizationId: string, id: string): Promise<RapportVu | null> {
  const [l] = await lireRapports(organizationId, eq(rapportsCommerciaux.id, id));
  return l ? enVue(l) : null;
}

export async function rapportDeLaSemaine(organizationId: string, commercialId: string, lundi: string): Promise<RapportVu | null> {
  const [l] = await lireRapports(organizationId, eq(rapportsCommerciaux.commercialId, commercialId), eq(rapportsCommerciaux.semaine, lundi));
  return l ? enVue(l) : null;
}

export interface TextesRapport {
  faitsMarquants?: string | null;
  difficultes?: string | null;
  semaineProchaine?: string | null;
}

async function ligneRapport(organizationId: string, commercialId: string, lundi: string): Promise<RapportCommercial> {
  await db.insert(rapportsCommerciaux).values({ id: newId(), organizationId, commercialId, semaine: lundi }).onConflictDoNothing();
  const [r] = await db.select().from(rapportsCommerciaux).where(and(eq(rapportsCommerciaux.organizationId, organizationId), eq(rapportsCommerciaux.commercialId, commercialId), eq(rapportsCommerciaux.semaine, lundi)));
  return r;
}

/** Enregistre les textes sans transmettre, ou transmet : les chiffres se figent et la Gérance est prévenue. */
export async function enregistrerRapportPour(
  organizationId: string,
  userId: string,
  commercialId: string,
  lundi: string,
  textes: TextesRapport,
  options: { transmettre: boolean; aTemps: boolean; aujourdhui: string },
): Promise<{ id: string; numero: string | null }> {
  if (!estLundi(lundi)) throw new Error("Semaine invalide.");
  if (lundi > options.aujourdhui) throw new Error("Cette semaine n'a pas commencé.");
  const c = await exigerCommercial(organizationId, commercialId);
  const avant = await ligneRapport(organizationId, commercialId, lundi);
  if (avant.statut === "vu") throw new Error("La Gérance a déjà vu ce rapport : il ne se modifie plus.");
  const valeurs = { faitsMarquants: propre(textes.faitsMarquants, 4000), difficultes: propre(textes.difficultes, 4000), semaineProchaine: propre(textes.semaineProchaine, 4000) };
  if (!options.transmettre) {
    if (avant.statut === "transmis") throw new Error("Ce rapport est déjà transmis : transmettez-le de nouveau pour le corriger.");
    await db.update(rapportsCommerciaux).set({ ...valeurs, updatedAt: maintenant(), version: avant.version + 1 }).where(and(eq(rapportsCommerciaux.id, avant.id), eq(rapportsCommerciaux.version, avant.version)));
    return { id: avant.id, numero: null };
  }
  if (!valeurs.faitsMarquants) throw new Error("Dites les faits marquants de la semaine : la Gérance lit d'abord cela.");
  const [chiffres, { objectifs }] = await Promise.all([chiffresSemaine(organizationId, c, lundi), objectifsDe(organizationId, commercialId, lundi)]);
  const numero = await db.transaction(async (tx) => {
    const annee = lundi.slice(0, 4);
    const num = avant.numero ?? (await prochainNumero(tx, organizationId, { cle: "rapport_commercial", prefix: `RAC-${annee}-`, padding: 5, periode: annee }));
    const [fait] = await tx
      .update(rapportsCommerciaux)
      .set({ ...valeurs, numero: num, statut: "transmis", chiffres, objectifs, transmisLe: maintenant(), aTemps: avant.aTemps ?? options.aTemps, updatedAt: maintenant(), version: avant.version + 1 })
      .where(and(eq(rapportsCommerciaux.id, avant.id), eq(rapportsCommerciaux.version, avant.version)))
      .returning({ id: rapportsCommerciaux.id });
    if (!fait) throw new Error("Le rapport a changé entre-temps : rechargez la page.");
    return num;
  });
  await tracerPour(organizationId, userId, { action: "commercial.rapport.transmettre", entite: "rapport_commercial", entiteId: avant.id, apres: { numero, semaine: lundi } });
  const gerance = (await utilisateursAyantDroit(organizationId, "commercial.prospection.superviser")).filter((u) => u !== userId);
  await notifier(organizationId, gerance, {
    categorie: "crm",
    titre: `📊 Rapport commercial de ${c.nom}`,
    corps: `${chiffres.visitesChantier} visites de chantier, ${chiffres.rendezVous} rendez-vous, ${chiffres.devis} devis, ${chiffres.affairesGagnees} affaire${chiffres.affairesGagnees > 1 ? "s" : ""} gagnée${chiffres.affairesGagnees > 1 ? "s" : ""}.`,
    lien: `/commercial/activite/rapports/${avant.id}`,
  });
  return { id: avant.id, numero };
}

/** La Gérance a lu : le rapport se fige, son mot part au commercial. */
export async function marquerVuPour(organizationId: string, userId: string, id: string, commentaire: string | null): Promise<void> {
  const r = await rapportParId(organizationId, id);
  if (!r || r.statut === "brouillon") throw new Error("Rapport introuvable.");
  if (r.statut === "vu") throw new Error("Ce rapport est déjà vu.");
  if (r.commercialUserId === userId) throw new Error("On ne vise pas son propre rapport.");
  const mot = propre(commentaire, 2000);
  const [fait] = await db
    .update(rapportsCommerciaux)
    .set({ statut: "vu", vuLe: maintenant(), vuParUserId: userId, commentaire: mot, updatedAt: maintenant(), version: r.version + 1 })
    .where(and(eq(rapportsCommerciaux.id, r.id), eq(rapportsCommerciaux.version, r.version)))
    .returning({ id: rapportsCommerciaux.id });
  if (!fait) throw new Error("Le rapport vient d'être corrigé : relisez-le avant de le viser.");
  await tracerPour(organizationId, userId, { action: "commercial.rapport.viser", entite: "rapport_commercial", entiteId: id });
  if (r.commercialUserId) {
    await notifier(organizationId, [r.commercialUserId], { categorie: "crm", titre: `✅ La Gérance a vu votre rapport ${r.numero}`, corps: mot, lien: `/commercial/activite/rapports/${id}` });
  }
}

// --------------------------------------------------------------- intégration

export type ParcoursVu = ParcoursIntegration & { commercial: string; commercialUserId: string | null };

export async function listerParcours(organizationId: string, commercialId: string | null): Promise<ParcoursVu[]> {
  const lignes = await db
    .select({ p: parcoursIntegration, commercial: nomCommercial, commercialUserId: commerciaux.userId })
    .from(parcoursIntegration)
    .innerJoin(commerciaux, eq(commerciaux.id, parcoursIntegration.commercialId))
    .leftJoin(employees, eq(employees.id, commerciaux.employeeId))
    .leftJoin(users, eq(users.id, commerciaux.userId))
    .where(and(eq(parcoursIntegration.organizationId, organizationId), isNull(parcoursIntegration.deletedAt), commercialId ? eq(parcoursIntegration.commercialId, commercialId) : undefined))
    .orderBy(sql`${parcoursIntegration.closLe} is not null`, desc(parcoursIntegration.debut));
  return lignes.map((l) => ({ ...l.p, commercial: l.commercial, commercialUserId: l.commercialUserId }));
}

export async function ouvrirParcoursPour(organizationId: string, userId: string, commercialId: string, debut: string): Promise<void> {
  if (!estDate(debut)) throw new Error("Indiquez le premier jour.");
  const c = await exigerCommercial(organizationId, commercialId);
  const id = newId();
  const [cree] = await db
    .insert(parcoursIntegration)
    .values({ id, organizationId, commercialId, debut, etapes: FEUILLE_DE_ROUTE.map((e) => ({ ...e })), creePar: userId })
    .onConflictDoNothing()
    .returning({ id: parcoursIntegration.id });
  if (!cree) throw new Error(`${c.nom} a déjà un parcours en cours.`);
  await tracerPour(organizationId, userId, { action: "commercial.integration.ouvrir", entite: "parcours_integration", entiteId: id, apres: { commercialId, debut } });
  if (c.userId && c.userId !== userId) {
    await notifier(organizationId, [c.userId], { categorie: "crm", titre: "🧭 Votre feuille de route des 90 premiers jours", corps: "Vos actions prioritaires et ce qui est attendu à 30, 60 et 90 jours.", lien: "/commercial/activite/integration" });
  }
}

/** Coche ou décoche une étape ; verrouillé, pour que deux coches simultanées ne s'écrasent pas. */
export async function cocherEtapePour(organizationId: string, acteur: { userId: string; nom: string; commercialId: string | null; superviser: boolean }, id: string, rang: number, fait: boolean, aujourdhui: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [p] = await tx.select().from(parcoursIntegration).where(and(eq(parcoursIntegration.organizationId, organizationId), eq(parcoursIntegration.id, id), isNull(parcoursIntegration.deletedAt))).for("update");
    if (!p || (!acteur.superviser && p.commercialId !== acteur.commercialId)) throw new Error("Parcours introuvable.");
    if (p.closLe) throw new Error("Ce parcours est clos.");
    if (!Number.isInteger(rang) || !p.etapes[rang]) throw new Error("Étape inconnue.");
    if (p.etapes[rang].type === "livrable" && !acteur.superviser) throw new Error("Un livrable se valide par la Gérance.");
    const etapes = p.etapes.map((e, i) => (i === rang ? { ...e, faitLe: fait ? aujourdhui : null, faitPar: fait ? acteur.nom : null } : e));
    await tx.update(parcoursIntegration).set({ etapes, updatedAt: maintenant(), version: p.version + 1 }).where(eq(parcoursIntegration.id, id));
  });
  await tracerPour(organizationId, acteur.userId, { action: "commercial.integration.cocher", entite: "parcours_integration", entiteId: id, apres: { rang, fait } });
}

export async function cloreParcoursPour(organizationId: string, userId: string, id: string, bilan: string): Promise<void> {
  const b = propre(bilan, 4000);
  if (!b) throw new Error("Rédigez le bilan : ce qui est acquis, ce qui reste à travailler, la décision.");
  const [p] = await db
    .update(parcoursIntegration)
    .set({ bilan: b, closLe: maintenant(), updatedAt: maintenant(), version: sql`${parcoursIntegration.version} + 1` })
    .where(and(eq(parcoursIntegration.organizationId, organizationId), eq(parcoursIntegration.id, id), isNull(parcoursIntegration.closLe), isNull(parcoursIntegration.deletedAt)))
    .returning({ commercialId: parcoursIntegration.commercialId });
  if (!p) throw new Error("Parcours introuvable, ou déjà clos.");
  await tracerPour(organizationId, userId, { action: "commercial.integration.clore", entite: "parcours_integration", entiteId: id });
  const c = (await commerciauxSuivis(organizationId)).find((x) => x.id === p.commercialId);
  if (c?.userId && c.userId !== userId) await notifier(organizationId, [c.userId], { categorie: "crm", titre: "🧭 Bilan de vos 90 premiers jours", corps: b, lien: "/commercial/activite/integration" });
}

// ---------------------------------------------------------------- passations

export type PassationVue = PassationChantier & {
  affaireNumero: string;
  affaireTitre: string;
  montant: number;
  client: string;
  projet: string | null;
  projetCode: string | null;
  destinataire: string | null;
  auteur: string | null;
  /** Qui porte l'affaire et qui l'a ouverte : pour savoir qui la voit. */
  commercialId: string | null;
  affaireCreePar: string | null;
};

export async function listerPassations(organizationId: string): Promise<PassationVue[]> {
  const lignes = await db
    .select({
      p: passationsChantier,
      affaireNumero: affaires.numero,
      affaireTitre: affaires.titre,
      montant: affaires.montant,
      commercialId: affaires.commercialId,
      affaireCreePar: affaires.creePar,
      client: tiers.nom,
      projet: projets.nom,
      projetCode: projets.code,
      destinataire: sql<string | null>`(select full_name from users u where u.id = ${passationsChantier.destinataireUserId})`,
      auteur: sql<string | null>`(select full_name from users u where u.id = ${passationsChantier.transmiseParUserId})`,
    })
    .from(passationsChantier)
    .innerJoin(affaires, eq(affaires.id, passationsChantier.affaireId))
    .innerJoin(tiers, eq(tiers.id, passationsChantier.clientId))
    .leftJoin(projets, eq(projets.id, passationsChantier.projetId))
    .where(and(eq(passationsChantier.organizationId, organizationId), isNull(passationsChantier.deletedAt)))
    .orderBy(desc(passationsChantier.transmiseLe));
  return lignes.map(({ p, ...reste }) => ({ ...p, ...reste }));
}

/** Les affaires gagnées qui attendent leur passation aux travaux. */
export async function affairesAPasser(organizationId: string) {
  return db
    .select({ id: affaires.id, numero: affaires.numero, titre: affaires.titre, client: tiers.nom, commercialId: affaires.commercialId, creePar: affaires.creePar, closeLe: affaires.closeLe })
    .from(affaires)
    .innerJoin(tiers, eq(tiers.id, affaires.tiersId))
    .where(
      and(
        eq(affaires.organizationId, organizationId),
        isNull(affaires.deletedAt),
        eq(affaires.etape, "gagnee"),
        sql`not exists (select 1 from ${passationsChantier} x where x.affaire_id = ${affaires.id})`,
      ),
    )
    .orderBy(desc(affaires.closeLe));
}

/** Ceux à qui un chantier peut être confié : les comptes qui consultent les projets. */
export async function conducteursPossibles(organizationId: string): Promise<{ userId: string; nom: string }[]> {
  const ayants = new Set(await utilisateursAyantDroit(organizationId, "projet.consulter"));
  const membres = await db
    .select({ userId: users.id, nom: users.fullName })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.organizationId, organizationId), eq(memberships.status, "actif")))
    .orderBy(asc(users.fullName));
  return membres.filter((m) => ayants.has(m.userId));
}

export interface SaisiePassation {
  projetId?: string | null;
  destinataireUserId: string | null;
  perimetre: string;
  delais?: string | null;
  debutPrevu?: string | null;
  finPrevue?: string | null;
  vigilance?: string | null;
  contactClient?: string | null;
  /** Les pièces cochées, parmi `PIECES_PASSATION`. */
  piecesFournies: readonly string[];
}

/** Passe une affaire gagnée aux travaux, ou renvoie un dossier complété. */
export async function transmettrePassationPour(organizationId: string, userId: string, affaireId: string, n: SaisiePassation, aujourdhui: string): Promise<{ id: string; numero: string }> {
  const [a] = await db.select().from(affaires).where(and(eq(affaires.organizationId, organizationId), eq(affaires.id, affaireId), isNull(affaires.deletedAt)));
  if (!a) throw new Error("Affaire introuvable.");
  if (a.etape !== "gagnee" || !a.tiersId) throw new Error("Seule une affaire gagnée se passe aux travaux.");
  const perimetre = propre(n.perimetre, 4000);
  if (!perimetre) throw new Error("Décrivez les travaux vendus : c'est ce que l'équipe exécutera.");
  const debutPrevu = propre(n.debutPrevu, 10);
  const finPrevue = propre(n.finPrevue, 10);
  if ((debutPrevu && !estDate(debutPrevu)) || (finPrevue && !estDate(finPrevue))) throw new Error("Date invalide.");
  if (debutPrevu && finPrevue && finPrevue < debutPrevu) throw new Error("La fin prévue précède le début.");
  if (!n.destinataireUserId || !(await conducteursPossibles(organizationId)).some((c) => c.userId === n.destinataireUserId)) throw new Error("Choisissez qui conduira les travaux.");
  if (n.projetId) {
    const [p] = await db.select({ clientId: projets.clientId }).from(projets).where(and(eq(projets.organizationId, organizationId), eq(projets.id, n.projetId), isNull(projets.deletedAt)));
    if (!p) throw new Error("Chantier introuvable.");
    if (p.clientId && p.clientId !== a.tiersId) throw new Error("Ce chantier est celui d'un autre client.");
  }
  const pieces: PiecePassation[] = PIECES_PASSATION.map((libelle) => ({ libelle, fournie: n.piecesFournies.includes(libelle) }));
  const valeurs = {
    projetId: n.projetId ?? null,
    destinataireUserId: n.destinataireUserId,
    perimetre,
    delais: propre(n.delais, 1000),
    debutPrevu,
    finPrevue,
    vigilance: propre(n.vigilance, 2000),
    contactClient: propre(n.contactClient, 200),
    pieces,
    transmiseParUserId: userId,
    transmiseLe: maintenant(),
  };
  const [avant] = await db.select().from(passationsChantier).where(eq(passationsChantier.affaireId, affaireId));
  let id: string;
  let numero: string;
  if (avant) {
    if (avant.statut !== "renvoyee") throw new Error("Cette affaire est déjà passée aux travaux.");
    ({ id, numero } = avant);
    const [fait] = await db
      .update(passationsChantier)
      .set({ ...valeurs, statut: "transmise", motifRenvoi: null, traiteeLe: null, traiteeParUserId: null, updatedAt: maintenant(), version: avant.version + 1 })
      .where(and(eq(passationsChantier.id, id), eq(passationsChantier.version, avant.version)))
      .returning({ id: passationsChantier.id });
    if (!fait) throw new Error("La passation a changé entre-temps : rechargez la page.");
  } else {
    id = newId();
    const annee = aujourdhui.slice(0, 4);
    const clientId = a.tiersId;
    numero = await db.transaction(async (tx) => {
      const num = await prochainNumero(tx, organizationId, { cle: "passation_chantier", prefix: `PAS-${annee}-`, padding: 5, periode: annee });
      await tx.insert(passationsChantier).values({ id, organizationId, numero: num, affaireId, clientId, ...valeurs });
      return num;
    });
  }
  await tracerPour(organizationId, userId, { action: "commercial.passation.transmettre", entite: "passation_chantier", entiteId: id, apres: { numero, affaire: a.numero } });
  if (n.destinataireUserId !== userId) {
    await notifier(organizationId, [n.destinataireUserId], { categorie: "projet", titre: `🏗️ Nouveau chantier à prendre : ${a.titre}`, corps: `Dossier ${numero} : lisez-le, puis acceptez-le ou demandez ce qui manque.`, lien: "/projets/passations" });
  }
  return { id, numero };
}

async function passationATraiter(organizationId: string, id: string, acteur: { userId: string; gererProjets: boolean }) {
  const p = (await listerPassations(organizationId)).find((x) => x.id === id);
  if (!p) throw new Error("Passation introuvable.");
  if (p.destinataireUserId !== acteur.userId && !acteur.gererProjets) throw new Error("Ce dossier est adressé à un autre conducteur de travaux.");
  if (p.statut !== "transmise") throw new Error("Ce dossier est déjà traité.");
  return p;
}

/** Les travaux acceptent le dossier : le projet s'ouvre, au client et au conducteur désignés, ou se rattache. */
export async function accepterPassationPour(organizationId: string, acteur: { userId: string; gererProjets: boolean }, id: string): Promise<{ projetId: string; code: string }> {
  const p = await passationATraiter(organizationId, id, acteur);
  const resultat = await db.transaction(async (tx) => {
    const [pris] = await tx
      .update(passationsChantier)
      .set({ statut: "acceptee", traiteeLe: maintenant(), traiteeParUserId: acteur.userId, updatedAt: maintenant(), version: p.version + 1 })
      .where(and(eq(passationsChantier.id, id), eq(passationsChantier.version, p.version), eq(passationsChantier.statut, "transmise")))
      .returning({ id: passationsChantier.id });
    if (!pris) throw new Error("Ce dossier vient d'être traité.");
    if (p.projetId) return { projetId: p.projetId, code: p.projetCode ?? "" };
    const [devis] = await tx
      .select({ id: piecesCommerciales.id, totalHt: piecesCommerciales.totalHt, projetId: piecesCommerciales.projetId })
      .from(piecesCommerciales)
      .innerJoin(affaires, eq(affaires.devisId, piecesCommerciales.id))
      .where(eq(affaires.id, p.affaireId));
    const projet = await creerProjetDans(
      tx,
      organizationId,
      { nom: p.affaireTitre, description: p.perimetre, clientId: p.clientId, responsableUserId: p.destinataireUserId, prixVente: devis?.totalHt ?? null, debut: p.debutPrevu, fin: p.finPrevue },
      acteur.userId,
    );
    await tx.update(passationsChantier).set({ projetId: projet.id }).where(eq(passationsChantier.id, id));
    // Le devis suit son chantier : sa facture et sa marge s'y retrouvent.
    if (devis && !devis.projetId) await tx.update(piecesCommerciales).set({ projetId: projet.id }).where(eq(piecesCommerciales.id, devis.id));
    return { projetId: projet.id, code: projet.code };
  });
  await tracerPour(organizationId, acteur.userId, { action: "commercial.passation.accepter", entite: "passation_chantier", entiteId: id, apres: resultat });
  if (p.transmiseParUserId && p.transmiseParUserId !== acteur.userId) {
    await notifier(organizationId, [p.transmiseParUserId], { categorie: "crm", titre: `✅ ${p.affaireTitre} : pris en charge par les travaux`, corps: `Dossier ${p.numero} accepté, chantier ${resultat.code}.`, lien: "/commercial/activite/passations" });
  }
  return resultat;
}

export async function renvoyerPassationPour(organizationId: string, acteur: { userId: string; gererProjets: boolean }, id: string, motif: string): Promise<void> {
  const m = propre(motif, 1000);
  if (!m) throw new Error("Dites ce qui manque au dossier.");
  const p = await passationATraiter(organizationId, id, acteur);
  const [fait] = await db
    .update(passationsChantier)
    .set({ statut: "renvoyee", motifRenvoi: m, traiteeLe: maintenant(), traiteeParUserId: acteur.userId, updatedAt: maintenant(), version: p.version + 1 })
    .where(and(eq(passationsChantier.id, id), eq(passationsChantier.version, p.version)))
    .returning({ id: passationsChantier.id });
  if (!fait) throw new Error("Ce dossier vient d'être traité.");
  await tracerPour(organizationId, acteur.userId, { action: "commercial.passation.renvoyer", entite: "passation_chantier", entiteId: id, apres: { motif: m } });
  if (p.transmiseParUserId) await notifier(organizationId, [p.transmiseParUserId], { categorie: "crm", titre: `↩️ ${p.affaireTitre} : dossier à compléter`, corps: m, lien: "/commercial/activite/passations" });
}
