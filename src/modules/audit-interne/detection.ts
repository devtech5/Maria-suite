import "server-only";

import { sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { fmt, fmtDateIso } from "@/lib/format";
import { FUSEAU_SQL } from "@/lib/fuseau-sql";
import { referentielPays } from "@/lib/pays";
import { reglages, symboleCourt } from "@/lib/reglages";
import { parametre } from "@/lib/parametres";
import { debutDonnees } from "@/modules/bilan/mesures";
import { listerDossiers } from "@/modules/comptabilite/dossier";
import { PREMIER_MOIS_RAPPELE } from "@/modules/comptabilite/dossier-regles";
import { echeancesFiscales } from "@/modules/comptabilite/programme";
import { ajouterJours } from "@/modules/presences/calcul";
import { finDeMois, libelleMois } from "@/modules/paie/calcul";
import { PIECES, type NaturePiece } from "@/modules/personnes/pieces";

import { PLAFOND_ESPECES, SMIG_MENSUEL, ajouterMois, duPays, CONTROLES, numerosManquants, obligationsAbsentes, type Cible, type CleControle, type Lecture } from "./regles";

/**
 * Les contrôles calculés. Chacun lit les vraies pièces et rend ce qu'il a
 * examiné et ce qui cloche. Rien n'est écrit.
 *
 * `examines` compte les éléments regardés : zéro veut dire « rien à
 * contrôler », jamais « conforme ».
 */

interface Contexte {
  org: string;
  jour: string;
  /** Début de la période qu'un contrôle fiscal peut reprendre : trois ans pleins avant l'année en cours. */
  depuis: string;
}

const local = (c: SQL) => sql`(${c} at time zone ${FUSEAU_SQL})::date`;
const q = (texte: string) => encodeURIComponent(texte);
const date = (j: string | null) => (j ? fmtDateIso(j) : null);
const montantEnMots = (n: number) => `${fmt(n)} ${symboleCourt()}`;
type Brut = Record<string, string | number | boolean | null>;

async function lignes(requete: SQL): Promise<Brut[]> {
  return [...(await db.execute<Brut>(requete))];
}
const nombre = async (requete: SQL): Promise<number> => Number((await lignes(requete))[0]?.n ?? 0);
const t = (v: Brut[string]) => String(v ?? "");

/**
 * Tout l'argent liquide sorti vers quelqu'un : factures réglées, bons, dépenses,
 * intervenants, mouvements saisis. Les salaires n'y sont pas : le plafond ne les vise pas.
 */
const sortiesEspeces = ({ org }: Contexte) => sql`(
  select 'reglement:' || r.id as cle, 'Règlement ' || r.numero || ' de la facture ' || f.numero as libelle, f.fournisseur_nom as qui, r.date_reglement as jour, r.montant, '/achats/factures?q=' || f.numero as lien
  from reglements_fournisseur r join comptes_tresorerie c on c.id = r.compte_tresorerie_id join factures_fournisseur f on f.id = r.facture_id
  where r.organization_id = ${org} and c.nature = 'caisse' and r.annule_le is null and r.deleted_at is null and f.deleted_at is null
  union all
  select 'bon:' || b.id, 'Bon de caisse ' || b.numero, b.beneficiaire, ${local(sql`b.decaisse_le`)}, b.montant, '/tresorerie/caisse/bons/' || b.id
  from bons_caisse b join comptes_tresorerie c on c.id = b.caisse_id
  where b.organization_id = ${org} and c.nature = 'caisse' and b.statut = 'decaisse' and b.deleted_at is null
  union all
  select 'depense:' || d.id, 'Dépense ' || d.numero || ' : ' || d.objet, coalesce(d.fournisseur_libelle, ''), ${local(sql`d.payee_le`)}, d.montant, '/projets/depenses'
  from depenses d where d.organization_id = ${org} and d.statut = 'payee' and d.moyen = 'especes' and d.deleted_at is null
  union all
  select 'intervenant:' || p.id, 'Bon de paiement ' || p.numero, w.nom, ${local(sql`p.paye_le`)}, p.montant, '/rh/intervenants'
  from bons_paiement p join workers w on w.id = p.worker_id
  where p.organization_id = ${org} and p.moyen = 'especes' and p.annule_le is null and p.deleted_at is null
  union all
  select 'mouvement:' || m.id, 'Mouvement ' || m.numero || ' : ' || m.libelle, coalesce(m.tiers_nom, ''), m.date_operation, m.montant, '/tresorerie/mouvements?q=' || m.numero
  from mouvements_tresorerie m join comptes_tresorerie c on c.id = m.compte_id
  where m.organization_id = ${org} and c.nature = 'caisse' and m.statut = 'valide' and m.nature in ('fournisseur', 'autre_sortie') and m.deleted_at is null
)`;

/** En poste au jour dit, hors stagiaires : ceux qui reçoivent un bulletin. */
const enPoste = ({ org }: Contexte) => sql`e.organization_id = ${org} and e.deleted_at is null and e.actif`;
const fiche = (id: Brut[string]) => `/rh/salaries/${t(id)}`;

const echeances = (organisme: "dgi" | "cnps") => async ({ org, jour }: Contexte): Promise<Lecture> => {
  const liste = (await echeancesFiscales(org, jour)).filter((e) => (/cnps|sociale/i.test(e.organisme ?? "") ? "cnps" : "dgi") === organisme);
  const cibles = liste
    .filter((e) => e.echeance < jour)
    .map((e): Cible => ({ cle: e.cle, libelle: e.libelle, detail: `attendu le ${fmtDateIso(e.echeance)}${e.estime ? ", montant estimé" : ""}`, montant: e.montant, lien: e.lien }));
  return { examines: liste.length, cibles };
};

const LECTEURS: Record<CleControle, (c: Contexte) => Promise<Lecture>> = {
  // ------------------------------------------------------------- impôts
  echeances_dgi: echeances("dgi"),
  echeances_cnps: echeances("cnps"),

  async obligations_absentes({ org }) {
    const suivies = await lignes(sql`select libelle from obligations_fiscales where organization_id = ${org} and deleted_at is null`);
    const absentes = obligationsAbsentes(suivies.map((l) => t(l.libelle)));
    return { examines: 5, cibles: absentes.map((o) => ({ cle: o.cle, libelle: o.libelle, detail: "aucun rappel prévu", lien: "/comptabilite/programme" })) };
  },

  async especes_plafond(c) {
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n from ${sortiesEspeces(c)} s where s.jour >= ${c.depuis}::date`),
      lignes(sql`select cle, libelle, qui, jour::text as jour, montant, lien from ${sortiesEspeces(c)} s where s.jour >= ${c.depuis}::date and montant > ${PLAFOND_ESPECES} order by montant desc`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.cle), libelle: t(x.libelle), detail: [x.qui, date(t(x.jour))].filter(Boolean).join(", le "), montant: Number(x.montant), lien: t(x.lien) })) };
  },

  async especes_fractionnees(c) {
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n from ${sortiesEspeces(c)} s where s.jour >= ${c.depuis}::date`),
      lignes(sql`
        select lower(trim(qui)) as qui_cle, min(qui) as qui, jour::text as jour, sum(montant) as montant, count(*) as n, string_agg(libelle, ' ; ' order by libelle) as pieces
        from ${sortiesEspeces(c)} s where s.jour >= ${c.depuis}::date and montant <= ${PLAFOND_ESPECES} and trim(qui) <> ''
        group by 1, s.jour having count(*) > 1 and sum(montant) > ${PLAFOND_ESPECES} order by s.jour desc`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: `${t(x.jour)}:${t(x.qui_cle)}:${t(x.montant)}`, libelle: `${t(x.qui)}, ${t(x.n)} paiements le ${fmtDateIso(t(x.jour))}`, detail: t(x.pieces).slice(0, 300), montant: Number(x.montant), lien: "/comptabilite/fiches" })) };
  },

  async fne_manquante({ org, jour }) {
    const [actif] = await lignes(sql`select 1 as oui from reglages_fne where organization_id = ${org} and actif and environnement = 'production' and deleted_at is null`);
    const emises = sql`p.organization_id = ${org} and p.nature = 'facture' and p.statut = 'emise' and p.deleted_at is null and p.date_piece >= ${`${jour.slice(0, 4)}-01-01`}::date`;
    const examines = await nombre(sql`select count(*) as n from pieces_commerciales p where ${emises}`);
    if (!actif) return { examines, cibles: [], impossible: "L'application n'est pas reliée à la FNE : elle ne sait pas quelles factures sont certifiées. Répondez à la déclaration sur la FNE, plus bas." };
    const l = await lignes(sql`
      select p.id, p.numero, p.client_nom, p.date_piece::text as jour, p.total_ttc from pieces_commerciales p
      where ${emises} and not exists (select 1 from certifications_fne f where f.piece_id = p.id and f.environnement = 'production' and f.statut = 'certifiee')
      order by p.date_piece desc`);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: `Facture ${t(x.numero)}`, detail: `${t(x.client_nom)}, le ${fmtDateIso(t(x.jour))}`, montant: Number(x.total_ttc), lien: `/commercial/factures?q=${q(t(x.numero))}` })) };
  },

  async fournisseur_sans_identifiant({ org, depuis }) {
    const base = sql`from factures_fournisseur f join tiers x on x.id = f.fournisseur_id
      where f.organization_id = ${org} and f.statut = 'comptabilisee' and f.deleted_at is null and f.total_tva > 0 and f.date_facture >= ${depuis}::date`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(distinct x.id) as n ${base}`),
      lignes(sql`select x.id, x.nom, count(*) as n, sum(f.total_tva) as tva ${base} and coalesce(trim(x.identifiant_fiscal), '') = '' group by x.id, x.nom order by 4 desc`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: t(x.nom), detail: `${t(x.n)} facture${Number(x.n) > 1 ? "s" : ""}, TVA déduite en regard`, montant: Number(x.tva), lien: `/commercial/fournisseurs?q=${q(t(x.nom))}` })) };
  },

  async regle_impot({ org }) {
    const [l] = await lignes(sql`select
      exists (select 1 from parametres_paie where organization_id = ${org} and verifie_le is not null and deleted_at is null) as paie,
      exists (select 1 from parametres_fiscaux where organization_id = ${org} and verifie_le is not null and deleted_at is null) as impot`);
    const cibles: Cible[] = [];
    if (!l.paie) cibles.push({ cle: "paie", libelle: "Barème de paie", detail: "impôt sur salaires, CNPS et CMU", lien: "/paie/bareme" });
    if (!l.impot) cibles.push({ cle: "impot", libelle: "Impôt sur les bénéfices", detail: "taux et minimum", lien: "/comptabilite/fiscalite/impot" });
    return { examines: 2, cibles };
  },

  async identite_entreprise({ org }) {
    const [o] = await lignes(sql`select tax_id, tax_regime, rccm, numero_employeur_social, address, legal_form, capital_social from organizations where id = ${org}`);
    const champs: [string, string, Brut[string]][] = [
      ["tax_id", referentielPays(reglages().pays).identifiantFiscal, o.tax_id],
      ["tax_regime", "Régime fiscal", o.tax_regime],
      ["rccm", "Registre du commerce", o.rccm],
      ["numero_employeur_social", "Numéro d'employeur à la sécurité sociale", o.numero_employeur_social],
      ["address", "Adresse", o.address],
      ["legal_form", "Forme juridique", o.legal_form],
      ["capital_social", "Capital social", o.capital_social],
    ];
    return { examines: champs.length, cibles: champs.filter(([, , v]) => v === null || t(v).trim() === "").map(([cle, libelle]) => ({ cle, libelle, detail: "non renseigné", lien: "/entreprise" })) };
  },

  // ------------------------------------------------------------- social
  async salaries_sans_cnps(c) {
    const qui = sql`${enPoste(c)} and e.contrat <> 'stage'`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n from employees e where ${qui}`),
      lignes(sql`select e.id, e.nom, e.poste, e.debut::text as debut from employees e where ${qui} and coalesce(trim(e.numero_cnps), '') = '' order by e.debut`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: t(x.nom), detail: `${t(x.poste)}, en poste depuis le ${fmtDateIso(t(x.debut))}`, lien: fiche(x.id) })) };
  },

  async mois_sans_paie({ org, jour }) {
    const [debut, periodes, [premier]] = await Promise.all([
      debutDonnees(org),
      lignes(sql`select mois from periodes_paie where organization_id = ${org} and statut = 'validee' and deleted_at is null`),
      lignes(sql`select min(debut)::text as debut from employees where organization_id = ${org} and deleted_at is null and actif and contrat <> 'stage'`),
    ]);
    if (!premier?.debut) return { examines: 0, cibles: [] };
    const validees = new Set(periodes.map((p) => t(p.mois)));
    const depart = [debut, t(premier.debut)].sort()[1].slice(0, 7);
    const cibles: Cible[] = [];
    let examines = 0;
    // Huit jours après la fin du mois, le salaire devrait être payé.
    for (let mois = depart; ajouterJours(finDeMois(mois), 8) < jour; mois = ajouterMois(`${mois}-01`, 1).slice(0, 7)) {
      examines += 1;
      if (!validees.has(mois)) cibles.push({ cle: mois, libelle: `Paie de ${libelleMois(mois)}`, detail: "non validée", lien: `/paie?mois=${mois}` });
    }
    return { examines, cibles: cibles.reverse() };
  },

  async salarie_hors_paie({ org, depuis }) {
    const base = sql`from periodes_paie p join employees e on e.organization_id = p.organization_id and e.deleted_at is null and e.actif and e.contrat <> 'stage'
      and e.debut <= (p.mois || '-01')::date and (e.fin is null or e.fin >= (p.mois || '-01')::date)
      where p.organization_id = ${org} and p.statut = 'validee' and p.deleted_at is null and p.mois >= ${depuis.slice(0, 7)}`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${base}`),
      lignes(sql`select e.id, e.nom, p.mois ${base} and not exists (select 1 from bulletins_paie b where b.periode_id = p.id and b.employe_id = e.id and b.annule_le is null and b.deleted_at is null) order by p.mois desc, e.nom`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: `${t(x.mois)}:${t(x.id)}`, libelle: t(x.nom), detail: `aucun bulletin en ${libelleMois(t(x.mois))}`, lien: `/paie?mois=${t(x.mois)}` })) };
  },

  async salaires_impayes({ org, jour }) {
    const base = sql`from bulletins_paie b join periodes_paie p on p.id = b.periode_id
      where b.organization_id = ${org} and p.statut = 'validee' and b.annule_le is null and b.deleted_at is null and b.net > 0
        and ((p.mois || '-01')::date + interval '1 month' + interval '8 days')::date <= ${jour}::date`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${base}`),
      lignes(sql`select b.id, b.nom, b.net, p.mois ${base} and b.paye_le is null order by p.mois, b.nom`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: t(x.nom), detail: `salaire de ${libelleMois(t(x.mois))}`, montant: Number(x.net), lien: `/paie?mois=${t(x.mois)}` })) };
  },

  async sous_smig(c) {
    const qui = sql`${enPoste(c)} and e.contrat <> 'stage'`;
    const salaire = sql`greatest(e.salaire_base, coalesce(e.net_convenu, 0))`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n from employees e where ${qui}`),
      lignes(sql`select e.id, e.nom, ${salaire} as salaire from employees e where ${qui} and ${salaire} < ${SMIG_MENSUEL} order by e.nom`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: t(x.nom), detail: Number(x.salaire) > 0 ? `salaire de base de ${montantEnMots(Number(x.salaire))}` : "salaire non renseigné", lien: fiche(x.id) })) };
  },

  // ---------------------------------------------------------- personnel
  async contrat_absent(c) {
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n from employees e where ${enPoste(c)}`),
      lignes(sql`
        select e.id, e.nom, e.poste, upper(e.contrat::text) as contrat from employees e where ${enPoste(c)}
          and not exists (select 1 from contrats_travail k where k.employee_id = e.id and k.signe_le is not null and k.annule_le is null and k.deleted_at is null)
          and not exists (select 1 from pieces_employe p where p.employee_id = e.id and p.nature = 'contrat_travail' and p.deleted_at is null)
        order by e.contrat = 'cdi', e.nom`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: t(x.nom), detail: `${t(x.poste)}, ${t(x.contrat)}`, lien: fiche(x.id) })) };
  },

  async terme_depasse(c) {
    const qui = sql`${enPoste(c)} and e.contrat <> 'cdi'`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n from employees e where ${qui}`),
      lignes(sql`select e.id, e.nom, upper(e.contrat::text) as contrat, e.fin::text as fin from employees e where ${qui} and e.fin < ${c.jour}::date order by e.fin`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: `${t(x.id)}:${t(x.fin)}`, libelle: t(x.nom), detail: `${t(x.contrat)} terminé le ${fmtDateIso(t(x.fin))}`, lien: fiche(x.id) })) };
  },

  async cdd_trop_long(c) {
    const qui = sql`${enPoste(c)} and e.contrat = 'cdd'`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n from employees e where ${qui}`),
      lignes(sql`select e.id, e.nom, e.debut::text as debut, e.fin::text as fin from employees e where ${qui} and e.fin > (e.debut + interval '2 years')::date order by e.nom`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: t(x.nom), detail: `du ${fmtDateIso(t(x.debut))} au ${fmtDateIso(t(x.fin))}`, lien: fiche(x.id) })) };
  },

  async reglement_interieur({ org, jour }) {
    const [version] = await lignes(sql`select id, numero, publie_le from reglement_versions where organization_id = ${org} and statut = 'publie' and deleted_at is null and date_effet <= ${jour}::date order by date_effet desc, numero desc limit 1`);
    if (!version) return { examines: 1, cibles: [{ cle: "publication", libelle: "Aucun règlement intérieur en vigueur dans l'application", lien: "/reglement/versions" }] };
    const membres = sql`from memberships m join users u on u.id = m.user_id where m.organization_id = ${org} and m.status = 'actif' and m.deleted_at is null`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${membres}`),
      lignes(sql`select u.id, u.full_name as nom ${membres} and not exists (select 1 from reglement_acceptations a where a.version_id = ${t(version.id)} and a.user_id = u.id) order by u.full_name`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: `${t(version.id)}:${t(x.id)}`, libelle: t(x.nom), detail: "n'a pas accepté le règlement en vigueur", lien: `/reglement/versions/${t(version.id)}` })) };
  },

  async piece_employe_expiree(c) {
    // Le terme d'un contrat se lit dans `terme_depasse`.
    const base = sql`from pieces_employe p join employees e on e.id = p.employee_id where ${enPoste(c)} and p.deleted_at is null and p.expire_le is not null and p.nature <> 'contrat_travail'`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${base}`),
      lignes(sql`select p.id, p.nature, p.expire_le::text as fin, e.id as employe, e.nom ${base} and p.expire_le < ${c.jour}::date order by p.expire_le`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: `${t(x.id)}:${t(x.fin)}`, libelle: t(x.nom), detail: `${PIECES[t(x.nature) as NaturePiece].libelle}, expirée le ${fmtDateIso(t(x.fin))}`, lien: fiche(x.employe) })) };
  },

  async dossier_incomplet(c) {
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n from employees e where ${enPoste(c)}`),
      lignes(sql`
        select * from (select e.id, e.nom,
          exists (select 1 from pieces_employe p where p.employee_id = e.id and p.nature in ('cni', 'passeport', 'carte_consulaire') and p.deleted_at is null) as identite,
          coalesce(trim(e.contact_urgence_telephone), '') <> '' as urgence
        from employees e where ${enPoste(c)}) s where not (identite and urgence) order by nom`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: t(x.nom), detail: [!x.identite && "pièce d'identité", !x.urgence && "contact d'urgence"].filter(Boolean).join(" et ") + " à compléter", lien: fiche(x.id) })) };
  },

  // --------------------------------------------------------- trésorerie
  async caisse_negative({ org, depuis }) {
    const caisses = sql`from comptes_tresorerie c where c.organization_id = ${org} and c.nature = 'caisse' and c.deleted_at is null`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${caisses} and exists (select 1 from lignes_ecriture x where x.organization_id = ${org} and x.compte = c.compte)`),
      lignes(sql`
        with jours as (
          select x.compte, e.date_ecriture as jour, sum(x.debit) - sum(x.credit) as mvt
          from lignes_ecriture x join ecritures e on e.id = x.ecriture_id where x.organization_id = ${org} group by 1, 2
        ), soldes as (select compte, jour, sum(mvt) over (partition by compte order by jour) as solde from jours)
        select c.id, c.nom, s.jour::text as jour, s.solde from soldes s join comptes_tresorerie c on c.compte = s.compte and c.organization_id = ${org}
        where c.nature = 'caisse' and c.deleted_at is null and s.solde < 0 and s.jour >= ${depuis}::date order by s.jour desc`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: `${t(x.id)}:${t(x.jour)}`, libelle: t(x.nom), detail: `solde de ${montantEnMots(Number(x.solde))} au soir du ${fmtDateIso(t(x.jour))}`, lien: "/tresorerie/caisse/tableau" })) };
  },

  async bon_sans_preuve({ org }) {
    const base = sql`from bons_caisse b where b.organization_id = ${org} and b.deleted_at is null and b.statut = 'decaisse' and b.decaisse_le < now() - make_interval(days => ${parametre("preuveJours")})`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${base}`),
      lignes(sql`select b.id, b.numero, b.beneficiaire, b.motif, b.montant, ${local(sql`b.decaisse_le`)}::text as jour ${base} and b.justificatif_chemin is null
        and not exists (select 1 from archives p where p.organization_id = b.organization_id and p.bon_caisse_id = b.id and p.retiree_le is null and p.deleted_at is null) order by b.decaisse_le`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: `Bon ${t(x.numero)} : ${t(x.motif)}`, detail: `${t(x.beneficiaire)}, le ${fmtDateIso(t(x.jour))}`, montant: Number(x.montant), lien: `/tresorerie/caisse/bons/${t(x.id)}` })) };
  },

  async depense_sans_preuve({ org, depuis }) {
    const base = sql`from depenses d where d.organization_id = ${org} and d.deleted_at is null and d.statut = 'payee' and d.payee_le >= ${depuis}::date`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${base}`),
      lignes(sql`select d.id, d.numero, d.objet, d.montant, ${local(sql`d.payee_le`)}::text as jour ${base} and not exists (select 1 from pieces_projet p where p.depense_id = d.id and p.nature in ('preuve_paiement', 'facture') and p.deleted_at is null) order by d.payee_le desc`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: `Dépense ${t(x.numero)} : ${t(x.objet)}`, detail: `payée le ${fmtDateIso(t(x.jour))}`, montant: Number(x.montant), lien: "/projets/depenses" })) };
  },

  async avance_ouverte({ org, jour }) {
    const base = sql`from avances_tresorerie a where a.organization_id = ${org} and a.deleted_at is null and a.annule_le is null and a.statut = 'ouverte'`;
    const limite = ajouterJours(jour, -parametre("avanceOuverteJours"));
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n from avances_tresorerie a where a.organization_id = ${org} and a.deleted_at is null and a.annule_le is null`),
      lignes(sql`select a.id, a.numero, a.beneficiaire, a.motif, ${local(sql`a.created_at`)}::text as jour,
        a.montant - coalesce((select sum(r.montant) from regularisations_avance r where r.avance_id = a.id and r.deleted_at is null), 0) as reste
        ${base} and coalesce(a.echeance, ${local(sql`a.created_at`)} + ${parametre("avanceOuverteJours")}::int) < ${jour}::date and (a.echeance is not null or ${local(sql`a.created_at`)} < ${limite}::date) order by a.created_at`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: `Avance ${t(x.numero)} : ${t(x.beneficiaire)}`, detail: `${t(x.motif)}, remise le ${fmtDateIso(t(x.jour))}`, montant: Number(x.reste), lien: `/tresorerie/caisse/avances/${t(x.id)}` })) };
  },

  async caisse_non_arretee({ org, jour }) {
    const limite = ajouterJours(jour, -parametre("arreteCaisseJours"));
    const l = await lignes(sql`
      select c.id, c.nom, (select max(a.date_arrete)::text from arretes_caisse a where a.compte_id = c.id and a.deleted_at is null) as dernier,
        (select min(e.date_ecriture)::text from lignes_ecriture x join ecritures e on e.id = x.ecriture_id where x.organization_id = ${org} and x.compte = c.compte) as premier
      from comptes_tresorerie c where c.organization_id = ${org} and c.nature = 'caisse' and c.actif and c.deleted_at is null`);
    const mouvementees = l.filter((x) => x.premier);
    return {
      examines: mouvementees.length,
      cibles: mouvementees
        .filter((x) => t(x.dernier ?? x.premier) < limite)
        .map((x) => ({ cle: `${t(x.id)}:${t(x.dernier)}`, libelle: t(x.nom), detail: x.dernier ? `comptée pour la dernière fois le ${fmtDateIso(t(x.dernier))}` : "jamais comptée", lien: "/tresorerie" })),
    };
  },

  async ecart_caisse({ org, depuis }) {
    const base = sql`from arretes_caisse a join comptes_tresorerie c on c.id = a.compte_id where a.organization_id = ${org} and a.deleted_at is null and a.date_arrete >= ${depuis}::date`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${base}`),
      lignes(sql`select a.id, a.numero, a.ecart, a.date_arrete::text as jour, a.observations, c.nom ${base} and a.ecart <> 0 order by a.date_arrete desc`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: `${t(x.nom)}, arrêté ${t(x.numero)}`, detail: [`${Number(x.ecart) < 0 ? "manque" : "excédent"} le ${fmtDateIso(t(x.jour))}`, x.observations].filter(Boolean).join(" : "), montant: Math.abs(Number(x.ecart)), lien: "/tresorerie" })) };
  },

  async banque_non_rapprochee({ org, jour }) {
    const limite = ajouterJours(jour, -parametre("rapprochementJours"));
    const l = await lignes(sql`
      select c.id, c.nom, (select max(r.date_operation)::text from lignes_releve r where r.compte_id = c.id and r.deleted_at is null) as dernier,
        (select min(e.date_ecriture)::text from lignes_ecriture x join ecritures e on e.id = x.ecriture_id where x.organization_id = ${org} and x.compte = c.compte) as premier
      from comptes_tresorerie c where c.organization_id = ${org} and c.nature = 'banque' and c.actif and c.deleted_at is null`);
    const mouvementees = l.filter((x) => x.premier);
    return {
      examines: mouvementees.length,
      cibles: mouvementees
        .filter((x) => t(x.dernier ?? x.premier) < limite)
        .map((x) => ({ cle: `${t(x.id)}:${t(x.dernier)}`, libelle: t(x.nom), detail: x.dernier ? `dernier relevé importé jusqu'au ${fmtDateIso(t(x.dernier))}` : "aucun relevé importé", lien: `/tresorerie/rapprochement?compte=${t(x.id)}` })),
    };
  },

  async meme_personne({ org, depuis }) {
    const pieces = sql`(
      select 'bon:' || b.id as cle, 'Bon de caisse ' || b.numero || ' : ' || b.motif as libelle, b.montant, b.demande_par_user_id as demandeur, b.approuve_par_user_id as approbateur, ${local(sql`b.approuve_le`)} as jour, '/tresorerie/caisse/bons/' || b.id as lien
      from bons_caisse b where b.organization_id = ${org} and b.deleted_at is null and b.statut in ('approuve', 'decaisse')
      union all
      select 'depense:' || d.id, 'Dépense ' || d.numero || ' : ' || d.objet, d.montant, d.demandee_par_user_id, d.approuvee_par_user_id, ${local(sql`d.approuvee_le`)}, '/projets/depenses'
      from depenses d where d.organization_id = ${org} and d.deleted_at is null and d.statut in ('approuvee', 'payee')
      union all
      select 'commande:' || k.id, 'Bon de commande interne ' || k.numero || ' : ' || k.objet, k.total, k.demande_par_user_id, k.approuve_par_user_id, ${local(sql`k.approuve_le`)}, '/tresorerie/caisse/commandes/' || k.id
      from bons_commande_interne k where k.organization_id = ${org} and k.deleted_at is null and k.statut = 'approuve'
    )`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n from ${pieces} s where s.jour >= ${depuis}::date`),
      lignes(sql`select s.cle, s.libelle, s.montant, s.jour::text as jour, s.lien, u.full_name as nom from ${pieces} s join users u on u.id = s.approbateur where s.demandeur = s.approbateur and s.jour >= ${depuis}::date order by s.jour desc`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.cle), libelle: t(x.libelle), detail: `${t(x.nom)}, le ${fmtDateIso(t(x.jour))}`, montant: Number(x.montant), lien: t(x.lien) })) };
  },

  // -------------------------------------------------------------- achats
  async facture_sans_piece({ org, depuis }) {
    const base = sql`from factures_fournisseur f where f.organization_id = ${org} and f.statut = 'comptabilisee' and f.deleted_at is null and f.date_facture >= ${depuis}::date`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${base}`),
      lignes(sql`select f.id, f.numero, f.reference_fournisseur, f.fournisseur_nom, f.total_ttc, f.date_facture::text as jour ${base} and f.justificatif_chemin is null order by f.total_ttc desc`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: `${t(x.fournisseur_nom)}, facture ${t(x.reference_fournisseur)}`, detail: `${t(x.numero)}, le ${fmtDateIso(t(x.jour))}`, montant: Number(x.total_ttc), lien: `/achats/factures?q=${q(t(x.numero))}` })) };
  },

  async doublon({ org, depuis }) {
    const factures = sql`f.organization_id = ${org} and f.statut = 'comptabilisee' and f.deleted_at is null and f.date_facture >= ${depuis}::date`;
    const bons = sql`b.organization_id = ${org} and b.statut = 'decaisse' and b.deleted_at is null and b.decaisse_le >= ${depuis}::date`;
    const [examines, doubles, sorties] = await Promise.all([
      nombre(sql`select (select count(*) from factures_fournisseur f where ${factures}) + (select count(*) from bons_caisse b where ${bons}) as n`),
      lignes(sql`select f.id, g.id as autre, f.numero, g.numero as numero_autre, f.fournisseur_nom, f.total_ttc, g.date_facture::text as jour from factures_fournisseur f
        join factures_fournisseur g on g.organization_id = f.organization_id and g.fournisseur_id = f.fournisseur_id and g.total_ttc = f.total_ttc and g.id > f.id
          and abs(g.date_facture - f.date_facture) <= 15 and g.statut = 'comptabilisee' and g.deleted_at is null
        where ${factures} order by g.date_facture desc`),
      lignes(sql`select b.id, d.id as autre, b.numero, d.numero as numero_autre, b.beneficiaire, b.montant, ${local(sql`b.decaisse_le`)}::text as jour from bons_caisse b
        join bons_caisse d on d.organization_id = b.organization_id and d.montant = b.montant and lower(trim(d.motif)) = lower(trim(b.motif)) and lower(trim(d.beneficiaire)) = lower(trim(b.beneficiaire))
          and d.id > b.id and ${local(sql`d.decaisse_le`)} = ${local(sql`b.decaisse_le`)} and d.statut = 'decaisse' and d.deleted_at is null
        where ${bons} order by b.decaisse_le desc`),
    ]);
    return {
      examines,
      cibles: [
        ...doubles.map((x) => ({ cle: `facture:${t(x.id)}:${t(x.autre)}`, libelle: `${t(x.fournisseur_nom)} : ${t(x.numero)} et ${t(x.numero_autre)}`, detail: `même montant à quinze jours près, la seconde du ${fmtDateIso(t(x.jour))}`, montant: Number(x.total_ttc), lien: `/achats/factures?q=${q(t(x.fournisseur_nom))}` })),
        ...sorties.map((x) => ({ cle: `bon:${t(x.id)}:${t(x.autre)}`, libelle: `Bons ${t(x.numero)} et ${t(x.numero_autre)} : ${t(x.beneficiaire)}`, detail: `même montant et même motif le ${fmtDateIso(t(x.jour))}`, montant: Number(x.montant), lien: `/tresorerie/caisse/bons/${t(x.autre)}` })),
      ],
    };
  },

  async trou_numerotation({ org }) {
    const pieces = await lignes(sql`select numero, deleted_at is not null as supprimee, client_nom, total_ttc from pieces_commerciales where organization_id = ${org} and nature in ('facture', 'avoir') and numero is not null`);
    const supprimees = new Map(pieces.filter((p) => p.supprimee).map((p) => [t(p.numero), p]));
    // Une pièce à la corbeille garde son numéro en base : elle manque quand même à la suite qu'on présente.
    const absents = new Set([...numerosManquants(pieces.filter((p) => !p.supprimee).map((p) => t(p.numero))), ...supprimees.keys()]);
    return {
      examines: pieces.length,
      cibles: [...absents].sort().map((n) => {
        const s = supprimees.get(n);
        return { cle: n, libelle: n, detail: s ? `supprimée, ${t(s.client_nom)}` : "aucune pièce sous ce numéro", montant: s ? Number(s.total_ttc) : null, lien: "/commercial/factures" };
      }),
    };
  },

  // -------------------------------------------------------- comptabilité
  async ecriture_desequilibree({ org }) {
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n from ecritures where organization_id = ${org}`),
      lignes(sql`select e.id, e.numero, e.libelle, e.date_ecriture::text as jour, sum(x.debit) - sum(x.credit) as ecart from ecritures e join lignes_ecriture x on x.ecriture_id = e.id
        where e.organization_id = ${org} group by e.id having sum(x.debit) <> sum(x.credit) order by e.date_ecriture desc`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: `Écriture ${t(x.numero)} : ${t(x.libelle)}`, detail: `le ${fmtDateIso(t(x.jour))}`, montant: Math.abs(Number(x.ecart)), lien: "/comptabilite/ecritures" })) };
  },

  async compte_attente({ org }) {
    const attente = sql`from lignes_ecriture x where x.organization_id = ${org} and x.compte ~ '^47[1-5]'`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(distinct x.compte) as n ${attente}`),
      lignes(sql`select x.compte, min(x.libelle_compte) as libelle, sum(x.debit) - sum(x.credit) as solde ${attente} group by x.compte having sum(x.debit) <> sum(x.credit) order by x.compte`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: `${t(x.compte)}:${t(x.solde)}`, libelle: `${t(x.compte)} ${t(x.libelle)}`, detail: Number(x.solde) > 0 ? "solde débiteur" : "solde créditeur", montant: Math.abs(Number(x.solde)), lien: "/comptabilite" })) };
  },

  async exercice_ouvert({ org, jour }) {
    const annee = jour.slice(0, 4);
    const passes = await lignes(sql`select distinct e.exercice, exists (select 1 from exercices_clotures c where c.organization_id = ${org} and c.exercice = e.exercice and c.deleted_at is null) as clos from ecritures e where e.organization_id = ${org} and e.exercice < ${annee} order by 1`);
    return {
      examines: passes.length,
      cibles: passes.filter((x) => !x.clos && jour > `${Number(x.exercice) + 1}-04-30`).map((x) => ({ cle: t(x.exercice), libelle: `Exercice ${t(x.exercice)}`, detail: `à arrêter avant le 30 avril ${Number(x.exercice) + 1}`, lien: "/comptabilite/fiscalite" })),
    };
  },

  async dossier_mensuel({ org, jour }) {
    const dossiers = (await listerDossiers(org, jour)).filter((d) => d.mois >= PREMIER_MOIS_RAPPELE && d.echeance < jour);
    return { examines: dossiers.length, cibles: dossiers.filter((d) => d.situation === "en_retard").map((d) => ({ cle: d.mois, libelle: `Dossier de ${libelleMois(d.mois)}`, detail: `attendu le ${fmtDateIso(d.echeance)}`, lien: `/comptabilite/dossiers/${d.mois}` })) };
  },

  // --------------------------------------------------------------- biens
  async bien_sans_plan({ org }) {
    const base = sql`from actifs a where a.organization_id = ${org} and a.deleted_at is null and a.statut <> 'cede' and a.proprietaire_id is null`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${base}`),
      lignes(sql`select a.id, a.code, a.designation, a.valeur_acquisition as valeur ${base} and not exists (select 1 from plans_amortissement p where p.actif_id = a.id and p.deleted_at is null) order by a.valeur_acquisition desc, a.code`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: `${t(x.code)} ${t(x.designation)}`, detail: Number(x.valeur) > 0 ? null : "valeur d'achat non renseignée", montant: Number(x.valeur) || null, lien: "/comptabilite/immobilisations" })) };
  },

  async echeance_bien({ org, jour }) {
    const base = sql`from echeances h join actifs a on a.id = h.actif_id where h.organization_id = ${org} and h.deleted_at is null and a.deleted_at is null and a.statut <> 'cede' and h.honoree_le is null and h.echeance_le is not null and h.nature in ('assurance', 'visite', 'vignette', 'patente')`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${base}`),
      lignes(sql`select h.id, h.nature, h.echeance_le::text as jour, a.code, a.designation ${base} and h.echeance_le < ${jour}::date order by h.echeance_le`),
    ]);
    const noms: Record<string, string> = { assurance: "assurance", visite: "visite technique", vignette: "vignette", patente: "patente" };
    return { examines, cibles: l.map((x) => ({ cle: `${t(x.id)}:${t(x.jour)}`, libelle: `${t(x.code)} ${t(x.designation)}`, detail: `${noms[t(x.nature)]}, échue le ${fmtDateIso(t(x.jour))}`, lien: "/actifs/echeances" })) };
  },

  async document_expire({ org, jour }) {
    // Un document privé n'appartient qu'à celui qui l'a déposé : l'audit ne le lit pas.
    const base = sql`from documents d where d.organization_id = ${org} and d.deleted_at is null and d.expire_le is not null and d.visibilite <> 'prive'`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${base}`),
      lignes(sql`select d.id, d.nom, d.entite_libelle, d.expire_le::text as jour ${base} and d.expire_le < ${jour}::date order by d.expire_le`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: `${t(x.id)}:${t(x.jour)}`, libelle: t(x.nom), detail: [x.entite_libelle, `expiré le ${fmtDateIso(t(x.jour))}`].filter(Boolean).join(", "), lien: `/documents?q=${q(t(x.nom))}` })) };
  },

  async stock_negatif({ org }) {
    const soldes = sql`(select m.article_id, m.depot_id, sum(m.quantite) as solde from mouvements_stock m where m.organization_id = ${org} and m.deleted_at is null group by 1, 2)`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n from ${soldes} s`),
      lignes(sql`select s.article_id, s.depot_id, s.solde, a.designation, d.nom from ${soldes} s join articles a on a.id = s.article_id join depots d on d.id = s.depot_id where s.solde < 0 order by a.designation`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: `${t(x.article_id)}:${t(x.depot_id)}`, libelle: t(x.designation), detail: `${Number(x.solde) / 1000} en stock à ${t(x.nom)}`, lien: "/stock" })) };
  },

  async chantier_sans_budget({ org }) {
    const base = sql`from projets p where p.organization_id = ${org} and p.deleted_at is null and p.statut = 'en_cours'`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${base}`),
      lignes(sql`select p.id, p.code, p.nom ${base} and coalesce(p.budget, 0) = 0 and not exists (select 1 from budgets_chantier b where b.projet_id = p.id and b.montant_ht > 0 and b.deleted_at is null) order by p.nom`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: t(x.nom), detail: t(x.code), lien: `/comptabilite/chantiers/${t(x.id)}` })) };
  },

  async recommandation_retard({ org, jour }) {
    const base = sql`from recommandations_consultants r join cabinets_consultants c on c.id = r.cabinet_id join tiers x on x.id = c.tiers_id where r.organization_id = ${org} and r.deleted_at is null and c.deleted_at is null`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${base}`),
      lignes(sql`select r.id, r.texte, r.echeance::text as jour, x.nom ${base} and r.statut = 'a_faire' and r.echeance < ${jour}::date order by r.echeance`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: t(x.texte).slice(0, 160), detail: `${t(x.nom)}, attendue le ${fmtDateIso(t(x.jour))}`, lien: "/consultants/recommandations" })) };
  },

  // --------------------------------------------------------------- accès
  async compte_orphelin({ org, jour }) {
    const comptes = sql`from memberships m join users u on u.id = m.user_id where m.organization_id = ${org} and m.status = 'actif' and m.deleted_at is null and not m.is_owner`;
    const enPlace = sql`e.actif and e.deleted_at is null and (e.fin is null or e.fin >= ${jour}::date)`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${comptes}`),
      lignes(sql`select u.id, u.full_name as nom ${comptes} and exists (select 1 from employees e where e.organization_id = ${org} and e.user_id = u.id)
        and not exists (select 1 from employees e where e.organization_id = ${org} and e.user_id = u.id and ${enPlace}) order by u.full_name`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: t(x.nom), detail: "plus en poste au Personnel, compte toujours actif", lien: "/membres" })) };
  },

  async compte_sensible({ org }) {
    const groupes = await Promise.all((["organisation.membre.gerer", "tresorerie.bon.approuver", "personnes.paie.valider"] as const).map((d) => utilisateursAyantDroit(org, d)));
    const ids = [...new Set(groupes.flat())];
    if (ids.length === 0) return { examines: 0, cibles: [] };
    const l = await lignes(sql`select id, full_name as nom from users where totp_actif_le is null and id in (${sql.join(ids.map((i) => sql`${i}::uuid`), sql`, `)}) order by full_name`);
    return { examines: ids.length, cibles: l.map((x) => ({ cle: t(x.id), libelle: t(x.nom), detail: "approuve des dépenses, valide la paie ou gère les comptes", lien: "/membres" })) };
  },

  async compte_dormant({ org, jour }) {
    const jours = parametre("compteDormantJours");
    const limite = ajouterJours(jour, -jours);
    const comptes = sql`from memberships m join users u on u.id = m.user_id where m.organization_id = ${org} and m.status = 'actif' and m.deleted_at is null and not m.is_owner`;
    const [examines, l] = await Promise.all([
      nombre(sql`select count(*) as n ${comptes}`),
      lignes(sql`select u.id, u.full_name as nom, ${local(sql`u.last_login_at`)}::text as vu ${comptes} and ${local(sql`coalesce(u.last_login_at, m.created_at)`)} < ${limite}::date order by u.last_login_at nulls first`),
    ]);
    return { examines, cibles: l.map((x) => ({ cle: t(x.id), libelle: t(x.nom), detail: x.vu ? `dernière connexion le ${fmtDateIso(t(x.vu))}` : "jamais connecté", lien: "/membres" })) };
  },
};

/** Tous les contrôles du pays. `null` : la lecture a échoué, et l'écran le dit. */
export async function detecter(org: string, jour: string, seulement?: readonly string[]): Promise<Map<CleControle, Lecture | null>> {
  const contexte: Contexte = { org, jour, depuis: `${Number(jour.slice(0, 4)) - 3}-01-01` };
  const cles = duPays(CONTROLES, reglages().pays).map((c) => c.cle).filter((c) => !seulement || seulement.includes(c));
  const lues = new Map<CleControle, Lecture | null>();
  // Par paquets : quarante lectures d'un coup prendraient toutes les connexions de l'application.
  for (let i = 0; i < cles.length; i += 3) {
    await Promise.all(
      cles.slice(i, i + 3).map(async (cle) => {
        try {
          lues.set(cle, await LECTEURS[cle](contexte));
        } catch (erreur) {
          console.error(`Audit interne : contrôle « ${cle} » illisible`, erreur);
          lues.set(cle, null);
        }
      }),
    );
  }
  return lues;
}

/** Salariés en poste : certains points ne valent qu'au-dessus d'un effectif. */
export const effectif = (org: string): Promise<number> => nombre(sql`select count(*) as n from employees where organization_id = ${org} and deleted_at is null and actif and contrat <> 'stage'`);
