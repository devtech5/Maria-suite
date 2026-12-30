import "server-only";

import { sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import type { SoldeCompte } from "@/lib/comptabilite/etats";
import { tresorerie } from "@/lib/tableau-de-bord";
import { chantiersRentabilite } from "@/modules/comptabilite/chantiers";
import { soldesAuJour } from "@/modules/comptabilite/requetes";

import { pourCent, type CleBilan, type Mesures } from "./regles";
import { FUSEAU_SQL } from "@/lib/fuseau-sql";

/**
 * Les chiffres du bilan général sur une période, lus dans les modules.
 *
 * Les mêmes règles que les écrans d'où ils viennent : le chiffre d'affaires
 * compte les factures émises, le résultat relit les écritures comme les états
 * financiers, la marge passe par la rentabilité des chantiers. Une « photo »
 * se lit au soir du dernier jour, jamais à l'instant présent.
 */

const n = (v: string | number | null | undefined) => Number(v ?? 0);
const local = (colonne: SQL) => sql`(${colonne} at time zone ${FUSEAU_SQL})::date`;

type Groupe = Partial<Mesures>;
interface Bornes {
  org: string;
  du: string;
  au: string;
}

/** Une facture qui compte : émise, ni brouillon ni annulée par un avoir. */
export const FACTURE_COMPTEE = sql`p.nature = 'facture' and p.statut in ('emise', 'acceptee', 'convertie') and p.deleted_at is null`;

/** Le jour où un collaborateur a quitté l'effectif ; nul s'il est en poste. */
const SORTI_LE = sql`case when e.actif then null else coalesce(
  (select ${local(sql`max(a.created_at)`)} from audit_logs a where a.organization_id = e.organization_id and a.action = 'salarie.sortir' and a.entity_id = e.id),
  e.fin, ${local(sql`e.updated_at`)}) end`;

/** Le personnel, chacun avec le jour de sa sortie. */
export const personnel = (org: string) => sql`(select e.id, e.user_id, e.service, e.debut, ${SORTI_LE} as sorti_le from employees e where e.organization_id = ${org} and e.deleted_at is null)`;
export const enPosteAu = (jour: string) => sql`x.debut <= ${jour}::date and (x.sorti_le is null or x.sorti_le > ${jour}::date)`;

async function realisations({ org, du, au }: Bornes): Promise<Groupe> {
  const ouvert = sql`p.statut in ('en_cours', 'suspendu', 'termine') and coalesce(p.debut, ${local(sql`p.created_at`)}) <= ${au}::date and (p.statut <> 'termine' or coalesce(p.termine_le, p.fin) > ${au}::date)`;
  const [[p], [t], chantiers] = await Promise.all([
    db.execute<Record<"livres" | "demarres" | "en_cours" | "retard", string>>(sql`
      select count(*) filter (where p.statut = 'termine' and p.termine_le between ${du}::date and ${au}::date) as livres,
        count(*) filter (where p.statut in ('en_cours', 'suspendu', 'termine') and p.debut between ${du}::date and ${au}::date) as demarres,
        count(*) filter (where ${ouvert}) as en_cours,
        count(*) filter (where ${ouvert} and p.fin < ${au}::date) as retard
      from projets p where p.organization_id = ${org} and p.deleted_at is null`),
    // La situation déclare un cumul : les travaux de la période sont la différence de deux cumuls.
    db.execute<{ travaux: string }>(sql`
      with cumuls as (
        select s.projet_id, max(s.cumul_travaux_ht) filter (where s.arretee_au <= ${au}::date) as fin,
          max(s.cumul_travaux_ht) filter (where s.arretee_au < ${du}::date) as debut
        from situations_travaux s where s.organization_id = ${org} and s.deleted_at is null and s.annulee_le is null group by s.projet_id
      ) select coalesce(sum(coalesce(fin, 0) - coalesce(debut, 0)), 0) as travaux from cumuls`),
    chantiersRentabilite(org, { au }),
  ]);
  const reconnu = chantiers.reduce((s, c) => s + c.rentabilite.chiffreReconnu, 0);
  const marge = chantiers.reduce((s, c) => s + (c.rentabilite.chiffreReconnu > 0 ? c.rentabilite.margeReelle : 0), 0);
  return {
    projets_livres: n(p?.livres),
    projets_demarres: n(p?.demarres),
    projets_en_cours: n(p?.en_cours),
    projets_en_retard: n(p?.retard),
    travaux_executes: n(t?.travaux),
    marge_chantiers: pourCent(marge, reconnu),
  };
}

/** Mouvements des comptes sur la période, hors clôture, comme les états financiers. */
async function mouvements({ org, du, au }: Bornes): Promise<SoldeCompte[]> {
  const lignes = await db.execute<{ compte: string; debit: string; credit: string }>(sql`
    select l.compte, sum(l.debit) as debit, sum(l.credit) as credit
    from lignes_ecriture l join ecritures e on e.id = l.ecriture_id
    where l.organization_id = ${org} and e.origine <> 'cloture' and e.date_ecriture between ${du}::date and ${au}::date and l.compte ~ '^[678]'
    group by l.compte`);
  return lignes.map((l) => ({ compte: l.compte, libelle: "", debit: n(l.debit), credit: n(l.credit) }));
}

async function finances(b: Bornes): Promise<Groupe> {
  const { org, du, au } = b;
  const [comptes, soldes, [v]] = await Promise.all([
    mouvements(b),
    soldesAuJour(org, au),
    db.execute<Record<"ca" | "encaisse" | "creances" | "dettes", string>>(sql`
      select
        (select coalesce(sum(p.total_ht - p.avoirs_partiels_ht), 0) from pieces_commerciales p where p.organization_id = ${org} and ${FACTURE_COMPTEE} and p.date_piece between ${du}::date and ${au}::date) as ca,
        (select coalesce(sum(r.montant), 0) from reglements_piece r where r.organization_id = ${org} and r.deleted_at is null and r.annule_le is null and r.date_reglement between ${du}::date and ${au}::date) as encaisse,
        (select coalesce(sum(greatest(0, p.net_a_payer - coalesce((select sum(r.montant) from reglements_piece r where r.piece_id = p.id and r.deleted_at is null and r.annule_le is null and r.date_reglement <= ${au}::date), 0))), 0)
          from pieces_commerciales p where p.organization_id = ${org} and ${FACTURE_COMPTEE} and p.date_piece <= ${au}::date) as creances,
        (select coalesce(sum(greatest(0, f.total_ttc - f.avoirs - coalesce((select sum(r.montant) from reglements_fournisseur r where r.facture_id = f.id and r.deleted_at is null and r.annule_le is null and r.date_reglement <= ${au}::date), 0))), 0)
          from factures_fournisseur f where f.organization_id = ${org} and f.deleted_at is null and f.statut = 'comptabilisee' and f.date_facture <= ${au}::date) as dettes`),
  ]);
  return {
    chiffre_affaires: n(v?.ca),
    encaissements: n(v?.encaisse),
    // Les classes 6, 7 et 8 : leur solde est le résultat, celui des états financiers.
    charges: comptes.filter((c) => c.compte.startsWith("6")).reduce((s, c) => s + c.debit - c.credit, 0),
    resultat: comptes.reduce((s, c) => s + c.credit - c.debit, 0),
    tresorerie: tresorerie(soldes).reduce((s, x) => s + x.montant, 0),
    creances: n(v?.creances),
    dettes: n(v?.dettes),
  };
}

async function clients({ org, du, au }: Bornes): Promise<Groupe> {
  const [[f], [d], [a]] = await Promise.all([
    db.execute<{ factures: string; nouveaux: string }>(sql`
      select
        (select count(distinct p.client_id) from pieces_commerciales p where p.organization_id = ${org} and ${FACTURE_COMPTEE} and p.date_piece between ${du}::date and ${au}::date) as factures,
        (select count(*) from tiers t where t.organization_id = ${org} and t.deleted_at is null and t.est_client and ${local(sql`t.created_at`)} between ${du}::date and ${au}::date) as nouveaux`),
    db.execute<{ emis: string; gagnes: string }>(sql`
      select count(*) as emis, count(*) filter (where p.statut in ('acceptee', 'convertie')) as gagnes
      from pieces_commerciales p where p.organization_id = ${org} and p.deleted_at is null and p.nature = 'devis' and p.statut in ('emise', 'acceptee', 'refusee', 'convertie')
        and p.date_piece between ${du}::date and ${au}::date`),
    db.execute<{ gagnees: string; montant: string; perdues: string }>(sql`
      select count(*) filter (where a.etape = 'gagnee') as gagnees, coalesce(sum(a.montant) filter (where a.etape = 'gagnee'), 0) as montant, count(*) filter (where a.etape = 'perdue') as perdues
      from affaires a where a.organization_id = ${org} and a.deleted_at is null and ${local(sql`a.close_le`)} between ${du}::date and ${au}::date`),
  ]);
  return {
    clients_factures: n(f?.factures),
    nouveaux_clients: n(f?.nouveaux),
    devis_emis: n(d?.emis),
    transformation: pourCent(n(d?.gagnes), n(d?.emis)),
    affaires_gagnees: n(a?.gagnees),
    montant_gagne: n(a?.montant),
    affaires_perdues: n(a?.perdues),
  };
}

async function equipe({ org, du, au }: Bornes): Promise<Groupe> {
  const [[e], [p], [t]] = await Promise.all([
    db.execute<Record<"effectif" | "arrivees" | "departs", string>>(sql`
      select count(*) filter (where ${enPosteAu(au)}) as effectif,
        count(*) filter (where x.debut between ${du}::date and ${au}::date) as arrivees,
        count(*) filter (where x.sorti_le between ${du}::date and ${au}::date) as departs
      from ${personnel(org)} x`),
    db.execute<{ cout: string }>(sql`
      select coalesce(sum(b.cout_total), 0) as cout from bulletins_paie b join periodes_paie p on p.id = b.periode_id
      where b.organization_id = ${org} and b.deleted_at is null and b.annule_le is null and p.deleted_at is null and p.statut = 'validee' and p.mois between ${du.slice(0, 7)} and ${au.slice(0, 7)}`),
    db.execute<Record<"faites" | "datees" | "a_temps", string>>(sql`
      select count(*) as faites, count(t.echeance) as datees, count(*) filter (where ${local(sql`t.terminee_le`)} <= t.echeance) as a_temps
      from taches t where t.organization_id = ${org} and t.deleted_at is null and t.statut = 'terminee' and ${local(sql`t.terminee_le`)} between ${du}::date and ${au}::date`),
  ]);
  return {
    effectif: n(e?.effectif),
    arrivees: n(e?.arrivees),
    departs: n(e?.departs),
    masse_salariale: n(p?.cout),
    taches_faites: n(t?.faites),
    taches_a_temps: pourCent(n(t?.a_temps), n(t?.datees)),
  };
}

async function organisation({ org, du, au }: Bornes): Promise<Groupe> {
  const dans = (colonne: SQL) => sql`${local(colonne)} between ${du}::date and ${au}::date`;
  const [l] = await db.execute<Record<"achats" | "carburant" | "missions" | "besoins" | "fournis" | "visiteurs" | "courriers" | "pv", string>>(sql`
    select
      (select coalesce(sum(f.total_ht), 0) from factures_fournisseur f where f.organization_id = ${org} and f.deleted_at is null and f.statut = 'comptabilisee' and f.date_facture between ${du}::date and ${au}::date) as achats,
      (select coalesce(sum(c.montant), 0) from pleins_carburant c where c.organization_id = ${org} and c.deleted_at is null and ${dans(sql`c.fait_le`)}) as carburant,
      (select count(*) from missions m where m.organization_id = ${org} and m.deleted_at is null and m.statut = 'terminee' and ${dans(sql`m.cloture_le`)}) as missions,
      (select count(*) from lignes_besoin b where b.organization_id = ${org} and b.deleted_at is null and b.statut <> 'annule' and ${dans(sql`b.created_at`)}) as besoins,
      (select count(*) from lignes_besoin b where b.organization_id = ${org} and b.deleted_at is null and b.statut = 'fourni' and ${dans(sql`b.created_at`)}) as fournis,
      (select count(*) from visites v where v.organization_id = ${org} and v.deleted_at is null and ${dans(sql`v.arrivee_le`)}) as visiteurs,
      (select count(*) from plis c where c.organization_id = ${org} and c.deleted_at is null and c.sens = 'arrivee' and ${dans(sql`c.enregistre_le`)}) as courriers,
      (select count(*) from proces_verbaux v where v.organization_id = ${org} and v.deleted_at is null and v.statut = 'publie' and v.revision = 1 and ${dans(sql`v.publie_le`)}) as pv`);
  return {
    achats: n(l?.achats),
    carburant: n(l?.carburant),
    missions: n(l?.missions),
    besoins_fournis: pourCent(n(l?.fournis), n(l?.besoins)),
    visiteurs: n(l?.visiteurs),
    courriers: n(l?.courriers),
    proces_verbaux: n(l?.pv),
  };
}

const GROUPES = { realisations, finances, clients, equipe, organisation };

/** Tous les chiffres d'une période. Un secteur en panne n'emporte pas les autres : les siens restent nuls. */
export async function mesurer(org: string, du: string, au: string): Promise<{ mesures: Partial<Record<CleBilan, number | null>>; pannes: string[] }> {
  const pannes: string[] = [];
  const lus = await Promise.all(
    Object.entries(GROUPES).map(async ([cle, lire]) => {
      try {
        return await lire({ org, du, au });
      } catch (erreur) {
        console.error(`Bilan général : secteur « ${cle} » du ${du} au ${au}`, erreur);
        pannes.push(cle);
        return {};
      }
    }),
  );
  return { mesures: Object.assign({}, ...lus), pannes };
}

/** Le jour où les données de l'application commencent : la remise à zéro, sinon la création. */
export async function debutDonnees(org: string): Promise<string> {
  const [l] = await db.execute<{ jour: string | Date }>(sql`select ${local(sql`coalesce(donnees_effacees_le, created_at)`)} as jour from organizations where id = ${org}`);
  return l ? (l.jour instanceof Date ? l.jour.toISOString() : String(l.jour)).slice(0, 10) : "2020-01-01";
}
