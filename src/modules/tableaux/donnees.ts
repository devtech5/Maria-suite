import "server-only";

import { cache } from "react";
import { and, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import { definitionDroit, type Droit } from "@/lib/droits/catalogue";
import { droitsActifs } from "@/lib/droits/garde";
import { moduleOuvert } from "@/lib/modules/garde";
import { moisGlissants, remplir } from "@/lib/series-mensuelles";
import { echeancesClients, seriesTableauDeBord } from "@/lib/series-tableau-de-bord";
import { tresorerie } from "@/lib/tableau-de-bord";
import { etatAchats, listerCommandes, listerFactures } from "@/modules/achats/requetes";
import { listerEcheances } from "@/modules/actifs/requetes";
import { CLES_OBJECTIF, finSemaine, lundiDe } from "@/modules/activite-commerciale/regles";
import { chiffresSemaine, commerciauxSuivis, listerParcours, objectifsDe } from "@/modules/activite-commerciale/requetes";
import { sansPreuve } from "@/modules/archives/requetes";
import { accesBesoins } from "@/modules/besoins/acces";
import { fileDe, mesBesoins } from "@/modules/besoins/requetes";
import { bilanGeneral } from "@/modules/bilan/bilan";
import { accesBudgets } from "@/modules/budgets/acces";
import { budgetsDe } from "@/modules/budgets/budgets";
import { depensesDepartements } from "@/modules/budgets/depenses";
import { tauxConsomme, totalLignes } from "@/modules/budgets/regles";
import { tableauCommissions } from "@/modules/commerciaux/requetes";
import { chantiersRentabilite } from "@/modules/comptabilite/chantiers";
import { partBp } from "@/modules/comptabilite/chantiers-regles";
import { listerNotes } from "@/modules/calculs/donnees";
import { echeancesFiscales } from "@/modules/comptabilite/programme";
import { soldesParCompte } from "@/modules/comptabilite/requetes";
import { accesCourrier, masquer } from "@/modules/courrier/acces";
import { plisDe } from "@/modules/courrier/requetes";
import { accesCrm } from "@/modules/crm/acces";
import { bilanPipeline, limiteRelanceDevis, pondere, type Etape } from "@/modules/crm/regles";
import { listerAffaires } from "@/modules/crm/requetes";
import { listerPieces } from "@/modules/facturation/requetes";
import { listerReunions } from "@/modules/meeting/requetes";
import { listerMissions } from "@/modules/missions/requetes";
import { listerFournitures } from "@/modules/moyens-generaux/creation";
import { accesMagasin } from "@/modules/magasin/acces";
import { pretEnRetard } from "@/modules/magasin/regles";
import { bonsDe, compterBons, materielDehors, nomComplet, stockDe } from "@/modules/magasin/requetes";
import { listerPeriodes } from "@/modules/paie/requetes";
import { listerPleins, listerVehicules } from "@/modules/parc-auto/requetes";
import { listerEquipements, listerLicences } from "@/modules/parc-informatique/requetes";
import { equipeDe } from "@/modules/personnes/equipe";
import { listerSalaries } from "@/modules/personnes/requetes";
import { aReplacer, evenementsEntre } from "@/modules/planning/agenda";
import { etatActuel } from "@/modules/planning/calcul";
import { disponibilite, plagesParDefaut } from "@/modules/planning/commun-regles";
import { equipePlanning, feriesSur, horairesDe, planningSur } from "@/modules/planning/requetes";
import { decisionsEntre, planDeSemaine } from "@/modules/planning/suivi";
import { enRetard as suiviEnRetard } from "@/modules/planning/suivi-regles";
import { ajouterJours, heureLocale, horaireDu, instantLocal, jourLocal, jourSemaine, retardMinutes } from "@/modules/presences/calcul";
import { reglagesDe, salarieDuCompte } from "@/modules/presences/creation";
import { listerConges, listerPermissions, presencesDuJour, registre, soldesConges } from "@/modules/presences/requetes";
import type { FicheJournal } from "@/modules/projets/journal-fiche";
import { effectifFiche } from "@/modules/projets/journal-fiche";
import { avancementsProjets } from "@/modules/projets/avancement";
import { listerProjets } from "@/modules/projets/requetes";
import { listerVisites } from "@/modules/projets/visites";
import { accesProspection } from "@/modules/prospection/acces";
import { bilanPlan } from "@/modules/prospection/regles";
import { plansDe, prospectsDes } from "@/modules/prospection/requetes";
import { listerPv } from "@/modules/pv/donnees";
import { procesVerbaux } from "@/modules/pv/schema";
import { alertesReapprovisionnement, resumeStock } from "@/modules/stock/requetes";
import type { StatutRapport } from "@/modules/taches/rapports-regles";
import { attendus, rapportsDe, rapportsPeriode } from "@/modules/taches/rapports";
import { listerTaches, tachesEnRetard } from "@/modules/taches/requetes";
import { accesTransmissions } from "@/modules/transmissions/acces";
import { transmissionsDe } from "@/modules/transmissions/requetes";
import { accesVisiteurs } from "@/modules/visiteurs/acces";
import { journeeDe, visitesDe } from "@/modules/visiteurs/requetes";
import { categoriesVisibles } from "@/modules/validations/regles";
import { etatValidations } from "@/modules/validations/requetes";

import { appelleAvis, avancementFinitions, lotDeFinition, type TravailFinition } from "./architecture";

/**
 * Les lectures des tableaux de bord par métier.
 *
 * Chaque lecture passe par la fonction de l'écran d'où elle vient, avec la
 * portée de cet écran (les affaires qu'un commercial voit, les accueils d'un
 * agent, le contenu d'un pli confidentiel) : un tableau de bord ne montre
 * jamais plus que l'écran vers lequel il mène.
 *
 * Elles sont mises en cache par requête : un chiffre de tête et une carte
 * nourris par la même liste ne la lisent qu'une fois.
 */

/** La session et le jour, lus une fois. */
export const contexte = cache(async () => {
  const [session, droits] = await Promise.all([exigerEntreprise(), droitsActifs()]);
  return {
    session,
    org: session.organizationId,
    userId: session.userId,
    droits,
    jour: jourLocal(new Date()),
    /** Le droit est accordé et son module ouvert. */
    a: (d: Droit) => droits.has(d) && moduleOuvert(definitionDroit(d).moduleKey),
  };
});

const jourDe = (d: string | Date): string => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);

// -------------------------------------------------------------- finance

export const disponible = cache(async () => {
  const { org } = await contexte();
  const soldes = tresorerie(await soldesParCompte(org));
  return { soldes, total: soldes.reduce((s, x) => s + x.montant, 0) };
});

/**
 * Entrées et sorties d'argent par mois, d'après les écritures : le solde net
 * de chaque écriture sur les comptes de trésorerie, les mêmes que la carte du
 * disponible. Un virement d'un compte à l'autre s'annule de lui-même, et la
 * reprise des soldes d'ouverture n'est pas une entrée.
 */
export const fluxMensuels = cache(async () => {
  const { org, jour } = await contexte();
  const mois = moisGlissants(jour, 6);
  const lignes = await db.execute<{ mois: string; entrees: string; sorties: string }>(sql`
    select mois, coalesce(sum(net) filter (where net > 0), 0) as entrees, coalesce(-sum(net) filter (where net < 0), 0) as sorties
    from (
      select to_char(e.date_ecriture, 'YYYY-MM') as mois, sum(l.debit) - sum(l.credit) as net
      from lignes_ecriture l join ecritures e on e.id = l.ecriture_id
      where l.organization_id = ${org} and e.deleted_at is null and e.statut <> 'brouillon'
        and e.origine not in ('reprise', 'cloture') and e.date_ecriture >= ${`${mois[0]}-01`}
        and (l.compte like '52%' or l.compte like '53%' or l.compte like '55%' or l.compte like '57%' or l.compte like '585%')
      group by e.id, 1
    ) t group by mois`);
  return {
    mois,
    entrees: remplir(mois, lignes.map((l) => ({ mois: l.mois, total: Number(l.entrees) }))),
    sorties: remplir(mois, lignes.map((l) => ({ mois: l.mois, total: Number(l.sorties) }))),
  };
});

export const fiscales = cache(async () => {
  const { org, jour } = await contexte();
  return echeancesFiscales(org, jour);
});

/** Bons décaissés dans l'année, avec ou sans pièce justificative. */
export const justificatifs = cache(async () => {
  const { org, jour } = await contexte();
  const [l] = await db.execute<{ total: string; sans: string; montant: string; a_approuver: string; a_decaisser: string }>(sql`
    select count(*) filter (where b.statut = 'decaisse' and b.decaisse_le >= ${`${jour.slice(0, 4)}-01-01`}::date) as total,
      count(*) filter (where b.statut = 'decaisse' and b.decaisse_le >= ${`${jour.slice(0, 4)}-01-01`}::date and ${sansPreuve(sql`b`)}) as sans,
      coalesce(sum(b.montant) filter (where b.statut = 'decaisse' and b.decaisse_le >= ${`${jour.slice(0, 4)}-01-01`}::date and ${sansPreuve(sql`b`)}), 0) as montant,
      count(*) filter (where b.statut = 'demande') as a_approuver,
      count(*) filter (where b.statut = 'approuve') as a_decaisser
    from bons_caisse b where b.organization_id = ${org} and b.deleted_at is null`);
  const total = Number(l?.total ?? 0);
  const sans = Number(l?.sans ?? 0);
  return { total, sans, avec: total - sans, montantSans: Number(l?.montant ?? 0), aApprouver: Number(l?.a_approuver ?? 0), aDecaisser: Number(l?.a_decaisser ?? 0) };
});

export const bonsSansPreuve = cache(async () => {
  const { org } = await contexte();
  const lignes = await db.execute<{ id: string; numero: string; beneficiaire: string; montant: string; decaisse_le: string | Date }>(sql`
    select b.id, b.numero, b.beneficiaire, b.montant, b.decaisse_le from bons_caisse b
    where b.organization_id = ${org} and b.deleted_at is null and b.statut = 'decaisse' and ${sansPreuve(sql`b`)}
    order by b.decaisse_le limit 4`);
  return lignes.map((l) => ({ id: l.id, numero: l.numero, beneficiaire: l.beneficiaire, montant: Number(l.montant), jour: jourDe(l.decaisse_le) }));
});

/** Les derniers bons de caisse du compte. */
export const mesDerniersBons = cache(async () => {
  const { org, userId } = await contexte();
  const lignes = await db.execute<{ id: string; numero: string; motif: string; montant: string; statut: "demande" | "approuve" | "rejete" | "decaisse" | "annule" }>(sql`
    select id, numero, motif, montant, statut::text as statut from bons_caisse
    where organization_id = ${org} and deleted_at is null and demande_par_user_id = ${userId}::uuid order by created_at desc limit 5`);
  return lignes.map((l) => ({ ...l, montant: Number(l.montant) }));
});

/** Ce que pèsent les bons de caisse du compte. */
export const mesBons = cache(async () => {
  const { org, userId } = await contexte();
  const [l] = await db.execute<{ attente: string; montant: string; approuves: string }>(sql`
    select count(*) filter (where statut = 'demande') as attente, count(*) filter (where statut = 'approuve') as approuves,
      coalesce(sum(montant) filter (where statut in ('demande', 'approuve')), 0) as montant
    from bons_caisse where organization_id = ${org} and deleted_at is null and demande_par_user_id = ${userId}`);
  return { attente: Number(l?.attente ?? 0), approuves: Number(l?.approuves ?? 0), montant: Number(l?.montant ?? 0) };
});

export const periodes = cache(async () => listerPeriodes((await contexte()).org));

export const achats = cache(async () => etatAchats((await contexte()).org));
export const facturesOuvertes = cache(async () => listerFactures((await contexte()).org, { ouvertesSeulement: true }));
export const commandes = cache(async () => (await listerCommandes((await contexte()).org)).filter((c) => c.statut === "envoyee" || c.statut === "partielle"));

/** Budgets validés de l'année, avec le dépensé de chaque département. */
export const budgets = cache(async () => {
  const { org, jour } = await contexte();
  const exercice = Number(jour.slice(0, 4));
  const { acteur } = await accesBudgets();
  const [liste, depenses] = await Promise.all([budgetsDe(org, acteur, exercice), depensesDepartements(org, exercice)]);
  const lignes = liste
    .filter((b) => b.statut === "valide")
    .map((b) => {
      const depense = totalLignes(depenses.filter((d) => d.serviceId === b.serviceId));
      return { id: b.id, departement: b.departement, prevu: b.total, depense, taux: tauxConsomme(b.total, depense) ?? 0 };
    })
    .sort((x, y) => y.taux - x.taux);
  const prevu = lignes.reduce((s, l) => s + l.prevu, 0);
  const depense = lignes.reduce((s, l) => s + l.depense, 0);
  return { exercice, lignes, prevu, depense, taux: tauxConsomme(prevu, depense), enCours: liste.filter((b) => b.statut === "soumis" || b.statut === "valide_direction").length };
});

/** Le bilan général de l'exercice en cours, celui de l'écran Bilan. */
export const bilan = cache(async () => {
  const { org, jour } = await contexte();
  return bilanGeneral(org, Number(jour.slice(0, 4)), "annee", "an", jour);
});

/** Créances clients et dettes fournisseurs, par ancienneté de retard. */
export const anciennete = cache(async () => {
  const { org, jour } = await contexte();
  const tranches = async (requete: ReturnType<typeof sql>) => {
    const [l] = await db.execute<{ a_echoir: string; t30: string; t90: string; plus: string }>(sql`
      select coalesce(sum(reste) filter (where retard <= 0), 0) as a_echoir, coalesce(sum(reste) filter (where retard between 1 and 30), 0) as t30,
        coalesce(sum(reste) filter (where retard between 31 and 90), 0) as t90, coalesce(sum(reste) filter (where retard > 90), 0) as plus
      from (${requete}) t where reste > 0`);
    return [l?.a_echoir, l?.t30, l?.t90, l?.plus].map((v) => Number(v ?? 0));
  };
  const [clients, fournisseurs] = await Promise.all([
    tranches(sql`
      select p.net_a_payer - coalesce((select sum(r.montant) from reglements_piece r where r.piece_id = p.id and r.deleted_at is null and r.annule_le is null), 0) as reste,
        ${jour}::date - coalesce(p.echeance, p.date_piece) as retard
      from pieces_commerciales p where p.organization_id = ${org} and p.deleted_at is null and p.nature = 'facture' and p.statut = 'emise'`),
    tranches(sql`
      select f.total_ttc - f.avoirs - coalesce((select sum(r.montant) from reglements_fournisseur r where r.facture_id = f.id and r.deleted_at is null and r.annule_le is null), 0) as reste,
        ${jour}::date - f.echeance as retard
      from factures_fournisseur f where f.organization_id = ${org} and f.deleted_at is null and f.statut = 'comptabilisee'`),
  ]);
  return { clients, fournisseurs };
});

/** La marge des chantiers ouverts, celle de l'écran « Rentabilité des chantiers ». */
export const margesChantiers = cache(async () => {
  const { org } = await contexte();
  const liste = (await chantiersRentabilite(org)).filter((c) => c.statut === "en_cours" || c.statut === "suspendu");
  const chiffre = liste.reduce((s, c) => s + c.rentabilite.chiffreReconnu, 0);
  const marge = liste.reduce((s, c) => s + c.rentabilite.margeReelle, 0);
  return { liste, chiffre, marge, tauxBp: partBp(marge, chiffre), alertes: liste.filter((c) => c.rentabilite.etat === "deficitaire" || c.rentabilite.etat === "a_surveiller").length };
});

/** Ventes et caisse des six derniers mois ; chaque série suit son droit. */
export const series = cache(async () => {
  const { org, jour, a } = await contexte();
  return seriesTableauDeBord(org, jour, { ventes: a("commercial.piece.consulter"), caisse: a("tresorerie.consulter") });
});

// ------------------------------------------------------------- commerce

export const pieces = cache(async () => listerPieces((await contexte()).org));
export const aEncaisser = cache(async () => echeancesClients((await contexte()).org, 5));

/** Les affaires que le compte voit sur l'écran Affaires. */
export const affaires = cache(async () => {
  const { org, jour } = await contexte();
  const [acces, toutes] = await Promise.all([accesCrm(), listerAffaires(org)]);
  const liste = toutes.filter((x) => acces.voit(x));
  const ouvertes = liste.filter((x) => x.etape !== "gagnee" && x.etape !== "perdue");
  const bilan = bilanPipeline(
    liste.map((x) => ({ etape: x.etape as Etape, montant: x.montant, probabilite: x.probabilite, dateCloturePrevue: x.dateCloturePrevue, closeLe: x.closeLe ? x.closeLe.toISOString().slice(0, 10) : null })),
    jour,
  );
  return { liste, ouvertes, bilan, pondere: ouvertes.reduce((s, x) => s + pondere(x.montant, x.probabilite), 0) };
});

export const commissionsDuMois = cache(async () => {
  const { org, jour } = await contexte();
  return tableauCommissions(org, jour.slice(0, 7));
});

export const prospection = cache(async () => {
  const { org, jour } = await contexte();
  const acces = await accesProspection();
  // Sans fiche de commercial ni droit de superviser, l'écran est vide : ici aussi.
  if (!acces.superviser && !acces.monCommercialId) return null;
  const plans = await plansDe(org, { commercialId: acces.superviser ? null : acces.monCommercialId });
  const prospects = await prospectsDes(org, plans.map((p) => p.id));
  return { plans: plans.filter((p) => p.statut === "ouvert").length, bilan: bilanPlan(prospects, prospects.flatMap((p) => p.actions), jour) };
});

/**
 * La semaine du commercial et ses indices : activité et objectifs fixés par la
 * Gérance, délai d'offre, transformation des devis, relances et marge. Ses
 * propres chiffres ; la somme de l'équipe pour qui la supervise.
 *
 * L'activité et les objectifs viennent d'« Activité commerciale », et les
 * indices suivent ses définitions : les deux écrans disent la même chose.
 */
export const semaineCommerciale = cache(async () => {
  const { org, userId, jour } = await contexte();
  const { superviser, monCommercialId } = await accesCrm();
  const debut = lundiDe(jour);
  const fin = finSemaine(debut);
  const relanceAvant = limiteRelanceDevis(jour);
  // Sans fiche de commercial, seule l'activité notée par le compte se compte : aucun devis ne porte cet identifiant.
  const suivis = superviser ? await commerciauxSuivis(org) : [{ id: monCommercialId ?? userId, userId }];
  const [semaines, [devis], [offre], commissions, parcours, [fiche]] = await Promise.all([
    Promise.all(suivis.map(async (c) => ({ chiffres: await chiffresSemaine(org, c, debut), vigueur: await objectifsDe(org, c.id, debut) }))),
    db.execute<{ emis: string; gagnes: string; a_relancer: string; relances: string }>(sql`
      select count(*) filter (where p.date_piece >= ${ajouterJours(fin, -89)}::date) as emis,
        count(*) filter (where p.date_piece >= ${ajouterJours(fin, -89)}::date and p.statut in ('acceptee', 'convertie')) as gagnes,
        count(*) filter (where p.statut = 'emise' and p.date_piece <= ${relanceAvant}::date) as a_relancer,
        count(*) filter (where p.statut = 'emise' and p.date_piece <= ${relanceAvant}::date and p.derniere_relance_le is not null) as relances
      from pieces_commerciales p
      where p.organization_id = ${org} and p.deleted_at is null and p.nature = 'devis' and p.statut not in ('brouillon', 'annulee')
        and (${superviser} or p.commercial_id = ${monCommercialId}::uuid)`),
    db.execute<{ heures: string | null }>(sql`
      select floor(avg(extract(epoch from (p.emise_le - a.created_at)) / 3600)) as heures
      from pieces_commerciales p join affaires a on a.devis_id = p.id
      where p.organization_id = ${org} and p.deleted_at is null and p.nature = 'devis' and p.statut not in ('brouillon', 'annulee')
        and a.deleted_at is null and p.emise_le >= a.created_at and p.date_piece >= ${ajouterJours(fin, -89)}::date
        and (${superviser} or p.commercial_id = ${monCommercialId}::uuid)`),
    commissionsDuMois(),
    superviser || !monCommercialId ? [] : listerParcours(org, monCommercialId),
    db.execute<{ debut: string | Date }>(sql`select debut from employees where organization_id = ${org} and user_id = ${userId}::uuid and deleted_at is null limit 1`),
  ]);
  const activite = CLES_OBJECTIF.map((cle) => ({
    cle,
    fait: semaines.reduce((s, x) => s + x.chiffres[cle], 0),
    objectif: semaines.reduce((s, x) => s + x.vigueur.objectifs[cle], 0),
  }));
  const miennes = commissions.filter((c) => superviser || c.commercial.id === monCommercialId);
  const ca = miennes.reduce((s, c) => s + c.realisation.caHt, 0);
  const marge = miennes.reduce((s, c) => s + c.realisation.marge, 0);
  const objectif = miennes.reduce((s, c) => s + c.commercial.objectifMensuel, 0);
  const emis = Number(devis?.emis ?? 0);
  const aRelancer = Number(devis?.a_relancer ?? 0);
  // Le parcours ouvert par la Gérance fait foi ; à défaut, la date d'embauche. Clos, il ne s'affiche plus.
  const ouvert = parcours.find((p) => p.closLe === null);
  return {
    equipe: superviser,
    debut,
    activite,
    /** Les objectifs ont été fixés par la Gérance, et non repris de la feuille de route. */
    fixes: semaines.length > 0 && semaines.every((x) => x.vigueur.depuis !== null),
    emis,
    transformation: emis > 0 ? Math.floor((Number(devis?.gagnes ?? 0) * 100) / emis) : null,
    aRelancer,
    relances: aRelancer > 0 ? Math.round((Number(devis?.relances ?? 0) * 100) / aRelancer) : null,
    delaiHeures: offre?.heures == null ? null : Number(offre.heures),
    ca,
    objectif,
    tauxMarge: ca > 0 ? Math.round((marge * 100) / ca) : null,
    debutIntegration: ouvert ? jourDe(ouvert.debut) : parcours.length === 0 && fiche ? jourDe(fiche.debut) : null,
  };
});

/** La semaine de chaque commercial, pour qui supervise l'équipe. */
export const semaineParCommercial = cache(async () => {
  const { org, jour } = await contexte();
  const debut = lundiDe(jour);
  const suivis = await commerciauxSuivis(org);
  const lignes = await Promise.all(
    suivis.map(async (c) => {
      const [chiffres, { objectifs }] = await Promise.all([chiffresSemaine(org, c, debut), objectifsDe(org, c.id, debut)]);
      // Chaque objectif compte pour autant ; le dépasser ne compense pas un autre.
      const vises = CLES_OBJECTIF.filter((cle) => objectifs[cle] > 0);
      const atteint = vises.reduce((s, cle) => s + Math.min(100, Math.floor((chiffres[cle] * 100) / objectifs[cle])), 0);
      return { id: c.id, nom: c.nom, chiffres, taux: vises.length > 0 ? Math.floor(atteint / vises.length) : null };
    }),
  );
  return { debut, lignes: lignes.sort((x, y) => (y.taux ?? -1) - (x.taux ?? -1) || x.nom.localeCompare(y.nom, "fr")) };
});

const avancements = cache(async () => avancementsProjets((await contexte()).org));

/**
 * Les projets des clients que le commercial suit : le nom et l'avancement,
 * jamais un montant. Un commercial n'a pas l'écran Projets ; il a besoin de
 * savoir où en est ce qu'il a vendu.
 */
export const projetsClients = cache(async () => {
  const { org, userId } = await contexte();
  const { superviser, monCommercialId } = await accesCrm();
  const lignes = await db.execute<{ id: string; nom: string; client: string; statut: string; fin: string | Date | null }>(sql`
    select p.id, p.nom, t.nom as client, p.statut::text as statut, p.fin
    from projets p join tiers t on t.id = p.client_id
    where p.organization_id = ${org} and p.deleted_at is null and p.statut in ('preparation', 'en_cours', 'suspendu')
      and (${superviser} or p.client_id in (
        select a.tiers_id from affaires a where a.organization_id = ${org} and a.deleted_at is null and a.tiers_id is not null
          and (a.commercial_id = ${monCommercialId}::uuid or a.cree_par = ${userId}::uuid)
        union select c.client_id from pieces_commerciales c where c.organization_id = ${org} and c.deleted_at is null and c.commercial_id = ${monCommercialId}::uuid))
    order by p.fin nulls last, p.nom limit 6`);
  const av = await avancements();
  return lignes.map((l) => ({ id: l.id, nom: l.nom, client: l.client, statut: l.statut, fin: l.fin ? jourDe(l.fin) : null, avancement: av.get(l.id)?.taux ?? null }));
});

// ------------------------------------------------- présences et accueil

/** Le registre des deux dernières semaines et du mois en cours. */
export const presence = cache(async () => {
  const { org, jour } = await contexte();
  const reglages = await reglagesDe(org);
  const debutMois = `${jour.slice(0, 7)}-01`;
  const quinzaine = ajouterJours(jour, -13);
  const debut = debutMois < quinzaine ? debutMois : quinzaine;
  const { jours, lignes } = await registre(org, debut, jour, reglages, jour, heureLocale(new Date(), reglages.fuseau));
  const parJour = jours.map((j, i) => {
    const etats = lignes.map((l) => l.jours[i]);
    return {
      jour: j,
      presents: etats.filter((e) => e.etat === "present").length,
      retards: etats.filter((e) => e.etat === "present" && e.retard > 0).length,
      absents: etats.filter((e) => e.etat === "absent").length,
      conges: etats.filter((e) => e.etat === "conge").length,
      permissions: etats.filter((e) => e.etat === "permission").length,
      attendus: etats.filter((e) => e.etat === "avenir").length,
    };
  });
  const dernier = jours.length - 1;
  const equipe = lignes
    .filter((l) => l.jours[dernier].etat !== "hors_contrat")
    .map((l) => ({ id: l.salarie.id, nom: l.salarie.nom, etat: l.jours[dernier] }));
  const retardsMois = lignes
    .map((l) => {
      const minutes = l.jours.flatMap((e, i) => (jours[i] >= debutMois && e.etat === "present" && e.retard > 0 ? [e.retard] : []));
      return { id: l.salarie.id, nom: l.salarie.nom, nombre: minutes.length, minutes: minutes.reduce((s, m) => s + m, 0) };
    })
    .filter((l) => l.nombre > 0)
    .sort((x, y) => y.nombre - x.nombre || y.minutes - x.minutes);
  return { parJour, aujourdhui: parJour[dernier], equipe, retardsMois };
});

/** Congés et permissions qui attendent la décision du compte : toutes avec le droit, sinon celles de son équipe. */
export const demandesEnAttente = cache(async () => {
  const { org, userId, a } = await contexte();
  const siens = a("conges.valider") ? null : (await equipeDe(org, userId)).fiches;
  if (siens?.size === 0) return [];
  const [conges, permissions] = await Promise.all([listerConges(org, { statuts: ["demande"], limite: 300 }), listerPermissions(org, { statuts: ["demande"], limite: 300 })]);
  return [
    ...conges.filter((c) => !siens || siens.has(c.employeeId)).map((c) => ({ id: c.id, nom: c.nom, libelle: c.libelleNature, debut: c.debut, fin: c.fin, href: "/presences/conges", creeLe: c.creeLe })),
    ...permissions.filter((p) => !siens || siens.has(p.employeeId)).map((p) => ({ id: p.id, nom: p.nom, libelle: `Permission · ${p.libelleMotif}`, debut: p.debut, fin: p.fin, href: "/presences/permissions", creeLe: p.creeLe })),
  ].sort((x, y) => x.creeLe.getTime() - y.creeLe.getTime());
});

export const visites = cache(async () => {
  const { org } = await contexte();
  const [{ permis }, { jour, debut, fin, fuseau }] = await Promise.all([accesVisiteurs(), journeeDe(org)]);
  const [recentes, presentes, attendues] = await Promise.all([
    visitesDe(org, { accueilIds: permis, statuts: ["presente", "sortie"], du: new Date(debut.getTime() - 6 * 86_400_000), au: fin, limite: 1000 }),
    visitesDe(org, { accueilIds: permis, statuts: ["presente"], limite: 1000 }),
    visitesDe(org, { accueilIds: permis, statuts: ["attendue"], du: debut, limite: 200 }),
  ]);
  const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(jour, i - 6));
  const parJour = jours.map((j) => ({ jour: j, nombre: recentes.filter((v) => v.arriveeLe && jourLocal(v.arriveeLe, fuseau) === j).length }));
  const duJour = attendues.filter((v) => v.attenduLe && jourLocal(v.attenduLe, fuseau) === jour);
  return { parJour, aujourdhui: parJour[6].nombre, presentes, attendues, duJour, fuseau };
});

export const courrier = cache(async () => {
  const { org } = await contexte();
  const [acces, plis] = await Promise.all([accesCourrier(), plisDe(org, { statuts: ["enregistre", "impute", "recu", "a_expedier"], limite: 300 })]);
  return plis.map((p) => masquer(p, acces.voitContenu(p)));
});

// -------------------------------------------------- personnel et terrain

export const salaries = cache(async () => listerSalaries((await contexte()).org));

export const projets = cache(async () => listerProjets((await contexte()).org));

/** Dernière page de journal ou de fiche de chaque chantier ouvert. */
export const suiviChantiers = cache(async () => {
  const { org, jour } = await contexte();
  const lignes = await db.execute<{ projet_id: string; nom: string; jour: string | Date | null; ouvriers: number | null; encadrement: number | null; sous_traitants: number | null; fiche: FicheJournal | string | null; statut: string | null }>(sql`
    select p.id as projet_id, p.nom, j.jour, j.statut, j.effectif_ouvriers as ouvriers, j.effectif_encadrement as encadrement, j.effectif_sous_traitants as sous_traitants, j.fiche
    from projets p
    left join lateral (
      select * from journaux_chantier x where x.projet_id = p.id and x.deleted_at is null and x.jour <= ${jour}
      order by x.jour desc, x.effectif_ouvriers + x.effectif_encadrement + x.effectif_sous_traitants desc limit 1
    ) j on true
    where p.organization_id = ${org} and p.deleted_at is null and p.statut = 'en_cours'
    order by j.jour nulls first, p.nom`);
  const av = await avancements();
  return lignes.map((l) => {
    const fiche = typeof l.fiche === "string" ? (JSON.parse(l.fiche) as FicheJournal) : l.fiche;
    const dernier = l.jour ? jourDe(l.jour) : null;
    return {
      id: l.projet_id,
      nom: l.nom,
      dernier,
      aJour: dernier === jour,
      statut: l.statut,
      avancement: av.get(l.projet_id)?.taux ?? null,
      effectif: fiche?.personnel?.length ? effectifFiche(fiche.personnel).total : Number(l.ouvriers ?? 0) + Number(l.encadrement ?? 0) + Number(l.sous_traitants ?? 0),
    };
  });
});

/** Les projets à l'étude : ouverts, pas encore démarrés, avec leur DQE et leur planning. */
export const etudes = cache(async () => {
  const { org, jour } = await contexte();
  const lignes = await db.execute<{ id: string; nom: string; cree: string | Date; debut: string | Date | null; fin: string | Date | null; postes: string }>(sql`
    select p.id, p.nom, p.created_at as cree, p.debut, p.fin,
      (select count(*) from postes_dqe d where d.projet_id = p.id and d.deleted_at is null) as postes
    from projets p where p.organization_id = ${org} and p.deleted_at is null and p.statut = 'preparation' order by p.created_at`);
  return lignes.map((l) => ({
    id: l.id,
    nom: l.nom,
    jours: Math.max(0, Math.round((Date.parse(jour) - Date.parse(jourDe(l.cree))) / 86_400_000)),
    dqe: Number(l.postes) > 0,
    planifie: l.debut !== null && l.fin !== null,
  }));
});

/**
 * L'avancement des lots de finition des chantiers en cours : les tâches du
 * planning, et pour un projet qui n'y en a pas, la dernière réunion de
 * chantier que ce compte peut lire.
 */
export const finitions = cache(async () => {
  const { org, userId, a } = await contexte();
  const lignes = await db.execute<{ projet_id: string; projet: string; lot: string | null; titre: string; avancement: number; duree: number }>(sql`
    select p.id as projet_id, p.nom as projet, d.lot, l.titre, l.avancement, l.duree
    from lignes_planning l join projets p on p.id = l.projet_id left join postes_dqe d on d.id = l.poste_id and d.deleted_at is null
    where l.organization_id = ${org} and l.deleted_at is null and not l.jalon and p.deleted_at is null and p.statut = 'en_cours'
      and not exists (select 1 from lignes_planning e where e.parent_id = l.id and e.deleted_at is null)`);
  const travaux: TravailFinition[] = lignes
    .map((l) => ({ projetId: l.projet_id, projet: l.projet, lot: l.lot, titre: l.titre, avancement: Number(l.avancement), poids: Number(l.duree) }))
    .filter((t) => lotDeFinition(t.lot, t.titre) !== null);
  if (a("pv.consulter")) {
    const planifies = new Set(travaux.map((t) => t.projetId));
    const enCours = new Map((await projets()).filter((p) => p.statut === "en_cours" && !planifies.has(p.id)).map((p) => [p.id, p.nom]));
    const derniers = new Map<string, string>();
    if (enCours.size > 0) {
      for (const pv of await listerPv(org, { userId, valideur: a("pv.valider") })) {
        if (pv.type === "chantier" && pv.statut === "publie" && !pv.remplace && pv.projetId && enCours.has(pv.projetId) && !derniers.has(pv.projetId)) derniers.set(pv.projetId, pv.id);
      }
    }
    if (derniers.size > 0) {
      const pvs = await db
        .select({ projetId: procesVerbaux.projetId, chantier: procesVerbaux.chantier })
        .from(procesVerbaux)
        .where(and(eq(procesVerbaux.organizationId, org), inArray(procesVerbaux.id, [...derniers.values()])));
      for (const pv of pvs) {
        for (const x of pv.chantier?.avancement ?? []) travaux.push({ projetId: pv.projetId!, projet: enCours.get(pv.projetId!)!, lot: null, titre: x.lot, avancement: x.realise, poids: 1 });
      }
    }
  }
  return avancementFinitions(travaux);
});

/** Les bordereaux émis ou suivis par ce compte (tous, pour la supervision) qui appellent un avis. */
export const plans = cache(async () => {
  const [{ org }, acces] = [await contexte(), await accesTransmissions()];
  const liste = await transmissionsDe(org, { concerne: acces.superviser ? undefined : acces.moi, limite: 500 });
  return liste.filter((t) => t.sens !== "entrante" && acces.gere(t) && appelleAvis(t));
});

/** Rapports, sécurité et arrêts des chantiers sur les trente derniers jours. */
export const qualiteChantiers = cache(async () => {
  const { org, jour } = await contexte();
  const debut = lundiDe(jour);
  const [pages, [q]] = await Promise.all([
    db.execute<{ projet_id: string; jour: string | Date }>(sql`
      select distinct j.projet_id, j.jour from journaux_chantier j join projets p on p.id = j.projet_id
      where j.organization_id = ${org} and j.deleted_at is null and p.deleted_at is null and p.statut = 'en_cours' and j.jour >= ${debut}::date and j.jour <= ${jour}::date`),
    db.execute<{ pages: string; controlees: string; conformes: string; incidents: string; arrets: string }>(sql`
      select count(*) as pages, count(*) filter (where epi_conformes is not null) as controlees, count(*) filter (where epi_conformes) as conformes,
        count(*) filter (where coalesce(trim(incidents), '') <> '') as incidents, count(*) filter (where arret_intemperies) as arrets
      from journaux_chantier where organization_id = ${org} and deleted_at is null and jour >= ${ajouterJours(jour, -30)}::date and jour <= ${jour}::date`),
  ]);
  const controlees = Number(q?.controlees ?? 0);
  return {
    debut,
    rendus: new Set(pages.map((p) => `${p.projet_id}|${jourDe(p.jour)}`)),
    pages: Number(q?.pages ?? 0),
    controlees,
    epi: controlees > 0 ? Math.round((Number(q?.conformes ?? 0) * 100) / controlees) : null,
    incidents: Number(q?.incidents ?? 0),
    arrets: Number(q?.arrets ?? 0),
  };
});

/** Les rapports de visite que le compte peut lire ; un brouillon ne se voit que par son auteur. */
export const visitesChantier = cache(async () => {
  const { org, userId, jour, a } = await contexte();
  const relecteur = a("projet.gerer");
  const liste = await listerVisites(org, { userId, relecteur });
  return { relecteur, liste, duMois: liste.filter((v) => v.jour.slice(0, 7) === jour.slice(0, 7)).length, aRelire: liste.filter((v) => v.statut === "transmis").length, aCorriger: liste.filter((v) => v.statut === "a_corriger").length };
});

export const notesCalcul = cache(async () => (await listerNotes((await contexte()).org)).filter((n) => !n.annulee));

export const missions = cache(async () => listerMissions((await contexte()).org));

// ----------------------------------------------- stock, parcs et matériel

export const stock = cache(async () => resumeStock((await contexte()).org));
export const aCommander = cache(async () => alertesReapprovisionnement((await contexte()).org));

/** Pièces saisies au journal de stock, par mois et par sens. */
export const mouvementsStock = cache(async () => {
  const { org, jour } = await contexte();
  const mois = moisGlissants(jour, 6);
  const lignes = await db.execute<{ mois: string; entrees: string; sorties: string }>(sql`
    select to_char(effectue_le, 'YYYY-MM') as mois, count(*) filter (where type in ('reception', 'retour')) as entrees, count(*) filter (where type = 'vente') as sorties
    from mouvements_stock where organization_id = ${org} and effectue_le >= ${`${mois[0]}-01`}::date group by 1`);
  return {
    mois,
    entrees: remplir(mois, lignes.map((l) => ({ mois: l.mois, total: Number(l.entrees) }))),
    sorties: remplir(mois, lignes.map((l) => ({ mois: l.mois, total: Number(l.sorties) }))),
  };
});

export const vehicules = cache(async () => (await listerVehicules((await contexte()).org)).filter((v) => v.statut !== "cede"));

export const carburantMensuel = cache(async () => {
  const { org, jour } = await contexte();
  const mois = moisGlissants(jour, 6);
  const pleins = await listerPleins(org);
  return { mois, montants: remplir(mois, pleins.map((p) => ({ mois: jourLocal(p.faitLe).slice(0, 7), total: p.montant }))) };
});

export const echeancesMateriel = cache(async () => listerEcheances((await contexte()).org));
export const fournitures = cache(async () => listerFournitures((await contexte()).org));
export const equipements = cache(async () => (await listerEquipements((await contexte()).org)).filter((e) => e.statut !== "cede"));
export const licences = cache(async () => {
  const { org, jour } = await contexte();
  return listerLicences(org, jour);
});

// ------------------------------------------------------- travail de chacun

export const mesTaches = cache(async () => {
  const { org, userId, jour } = await contexte();
  const liste = await listerTaches(org, userId, "miennes");
  const debutMois = `${jour.slice(0, 7)}-01`;
  const ouvertes = liste.filter((t) => t.statut === "a_faire" || t.statut === "en_cours").sort((x, y) => (x.echeance ?? "9999").localeCompare(y.echeance ?? "9999"));
  const terminees = liste.filter((t) => t.statut === "terminee");
  return {
    ouvertes,
    enRetard: ouvertes.filter((t) => t.echeance !== null && t.echeance < jour).length,
    faitesDuMois: terminees.filter((t) => t.termineeLe && jourLocal(t.termineeLe) >= debutMois).length,
    aTemps: terminees.filter((t) => t.termineeLe && t.echeance && jourLocal(t.termineeLe) <= t.echeance).length,
    datees: terminees.filter((t) => t.termineeLe && t.echeance).length,
  };
});

export const retardsEquipe = cache(async () => {
  const { org, userId, jour, a } = await contexte();
  if (!a("taches.consulter")) return { liste: [], miennes: 0, autres: 0 };
  return tachesEnRetard(org, userId, a("taches.attribuer"), jour);
});

export const tachesEquipe = cache(async () => {
  const { org, userId } = await contexte();
  const liste = await listerTaches(org, userId, "toutes");
  return { aFaire: liste.filter((t) => t.statut === "a_faire").length, enCours: liste.filter((t) => t.statut === "en_cours").length, terminees: liste.filter((t) => t.statut === "terminee").length };
});

export const rapportsDuJour = cache(async () => {
  const { org, jour } = await contexte();
  const debut = ajouterJours(jour, -6);
  const [equipe, rapports] = await Promise.all([attendus(org), rapportsPeriode(org, debut, jour)]);
  const remis = rapports.filter((r) => r.statut !== "brouillon");
  const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(debut, i));
  const duJour = new Set(remis.filter((r) => r.jour === jour).map((r) => r.userId));
  return {
    attendus: equipe.length,
    remis: equipe.filter((e) => duJour.has(e.userId)).length,
    manquants: equipe.filter((e) => !duJour.has(e.userId)),
    parJour: jours.map((j) => ({ jour: j, nombre: remis.filter((r) => r.jour === j).length })),
  };
});

/** La fiche du personnel liée au compte, ses congés et ses demandes. */
export const monDossier = cache(async () => {
  const { org, userId, jour } = await contexte();
  const salarie = await salarieDuCompte(org, userId);
  if (!salarie) return null;
  const reglages = await reglagesDe(org);
  const [[solde], conges, permissions] = await Promise.all([
    soldesConges(org, reglages, jour, [salarie.id]),
    listerConges(org, { employeeId: salarie.id, limite: 5 }),
    listerPermissions(org, { employeeId: salarie.id, limite: 5 }),
  ]);
  const demandes = [
    ...conges.map((c) => ({ id: c.id, libelle: c.libelleNature, debut: c.debut, fin: c.fin, statut: c.statut, href: "/presences/conges" })),
    ...permissions.map((p) => ({ id: p.id, libelle: p.libelleMotif, debut: p.debut, fin: p.fin, statut: p.statut, href: "/presences/permissions" })),
  ].sort((x, y) => y.debut.localeCompare(x.debut));
  return { solde: solde ?? null, demandes };
});

/** Les sept derniers jours ouvrés du compte : son arrivée, et son rapport. */
export const maSemaine = cache(async () => {
  const { org, userId, jour } = await contexte();
  const jours: string[] = [];
  for (let j = jour; jours.length < 7; j = ajouterJours(j, -1)) if (jourSemaine(j) <= 5) jours.unshift(j);
  const [reglages, feries, pointages, rapports] = await Promise.all([
    reglagesDe(org),
    feriesSur(org, jours[0], jour),
    db.execute<{ jour: string | Date; arrivee: string | Date }>(sql`
      select jour, arrivee from presences where organization_id = ${org} and user_id = ${userId}::uuid and deleted_at is null and jour >= ${jours[0]}::date and jour <= ${jour}::date`),
    rapportsDe(org, userId, 14),
  ]);
  const arrivees = new Map(pointages.map((p) => [jourDe(p.jour), heureLocale(new Date(p.arrivee), reglages.fuseau)]));
  const remis = new Map(rapports.map((r) => [r.jour, r]));
  return jours.map((j) => {
    const arrivee = arrivees.get(j) ?? null;
    return { jour: j, arrivee, retard: arrivee && !feries.has(j) ? retardMinutes(arrivee, horaireDu(reglages.horaires, j).heureArrivee, reglages.toleranceMinutes) : 0, rapport: (remis.get(j)?.statut ?? null) as StatutRapport | null, minutes: remis.get(j)?.minutes ?? 0 };
  });
});

export const reunions = cache(async () => {
  const { org, userId } = await contexte();
  const debut = Date.now() - 3 * 3_600_000;
  return (await listerReunions(org, userId))
    .filter((r) => r.statut === "en_cours" || (r.statut === "planifiee" && r.debutPrevu.getTime() >= debut))
    .sort((x, y) => x.debutPrevu.getTime() - y.debutPrevu.getTime());
});

// ------------------------------------------------- direction et équipe

/** L'agenda de la direction : ce qui reste aujourd'hui et demain, et ce qu'un imprévu a délogé. */
export const agendaDirection = cache(async () => {
  const { org } = await contexte();
  const { fuseau } = await reglagesDe(org);
  const maintenant = new Date();
  const jour = jourLocal(maintenant, fuseau);
  const [evenements, replacer] = await Promise.all([evenementsEntre(org, instantLocal(jour, "00:00", fuseau), instantLocal(ajouterJours(jour, 7), "00:00", fuseau)), aReplacer(org)]);
  const dates = evenements.map((e) => ({ ...e, jour: jourLocal(e.debut, fuseau), heure: heureLocale(e.debut, fuseau), heureFin: heureLocale(e.fin, fuseau) }));
  return { jour, duJour: dates.filter((e) => e.jour <= jour), aVenir: dates.filter((e) => e.fin > maintenant), replacer };
});

/** Le plan d'action de la semaine et les décisions qui attendent encore. */
export const suiviDirection = cache(async () => {
  const { org, jour } = await contexte();
  const lundi = lundiDe(jour);
  const [plan, decisions] = await Promise.all([planDeSemaine(org, lundi), decisionsEntre(org, lundi, ajouterJours(lundi, 6))]);
  const actions = plan.map((l) => ({ id: l.ligne.id, libelle: l.ligne.libelle, responsable: l.responsable, echeance: l.ligne.echeance, statut: l.statut, retard: suiviEnRetard({ echeance: l.ligne.echeance, statut: l.statut }, jour) }));
  return { actions, faites: actions.filter((x) => x.statut === "realisee").length, enRetard: actions.filter((x) => x.retard).length, decisionsEnAttente: decisions.filter((x) => x.statut !== "realisee").length };
});

/** Qui est disponible, pris, sorti ou absent à cet instant, comme au planning commun. */
export const equipeMaintenant = cache(async () => {
  const { org, userId, droits } = await contexte();
  const [reglages, equipe] = await Promise.all([reglagesDe(org), equipePlanning(org)]);
  const { fuseau } = reglages;
  const maintenant = new Date();
  const jour = jourLocal(maintenant, fuseau);
  const suivie = moduleOuvert("presences") && reglages.pointageAuto;
  const ids = equipe.map((m) => m.userId);
  const [creneaux, horaires, feries, pointages] = await Promise.all([
    planningSur(org, instantLocal(jour, "00:00", fuseau), instantLocal(ajouterJours(jour, 1), "00:00", fuseau), ids, { userId, droits }, fuseau, maintenant),
    horairesDe(org, ids),
    feriesSur(org, jour, jour),
    suivie ? presencesDuJour(org, jour, fuseau) : Promise.resolve([]),
  ]);
  const defaut = plagesParDefaut(horaireDu(reglages.horaires, jour), reglages.joursTravailles);
  const parCompte = Map.groupBy(creneaux, (c) => c.userId);
  return equipe.map((m) => {
    const etat = etatActuel(maintenant, parCompte.get(m.userId) ?? [], feries.has(jour) ? [] : (horaires.get(m.userId) ?? defaut), fuseau);
    const pointage = pointages.find((p) => p.userId === m.userId || (m.employeeId !== null && p.employeeId === m.employeeId)) ?? null;
    return { id: m.userId, nom: m.nom, poste: m.poste, ...disponibilite(etat, pointage, suivie) };
  });
});

/** Les comptes de l'application : actifs, vus depuis sept jours, protégés par un code. */
export const comptes = cache(async () => {
  const { org } = await contexte();
  const lignes = await db.execute<{ id: string; nom: string; statut: string; role: string | null; protege: boolean; vu: string | Date | null }>(sql`
    select m.user_id as id, u.full_name as nom, m.status::text as statut, r.name as role, u.totp_actif_le is not null as protege,
      (select max(s.last_seen_at) from sessions s where s.user_id = m.user_id) as vu
    from memberships m join users u on u.id = m.user_id left join roles r on r.id = m.role_id
    where m.organization_id = ${org} and m.deleted_at is null order by vu asc nulls first, u.full_name`);
  const limite = Date.now() - 7 * 86_400_000;
  const liste = lignes.map((l) => ({ id: l.id, nom: l.nom, role: l.role, actif: l.statut === "actif", protege: l.protege, vu: l.vu ? new Date(l.vu) : null }));
  const actifs = liste.filter((l) => l.actif);
  const recent = (l: (typeof liste)[number]) => l.vu !== null && l.vu.getTime() >= limite;
  return { actifs: actifs.length, fermes: liste.length - actifs.length, vus: actifs.filter(recent).length, proteges: actifs.filter((l) => l.protege).length, dormants: actifs.filter((l) => !recent(l)) };
});

/** Les magasins de chantier que le compte voit : ceux qu'il tient, ceux qu'il conduit, tous pour la supervision. */
export const magasin = cache(async () => {
  const { org, jour } = await contexte();
  const a = await accesMagasin();
  const sites = a.sites.filter((s) => s.actif);
  const ids = sites.map((s) => s.id);
  const [attente, derniers, comptes, stockSites, prets] = await Promise.all([
    bonsDe(org, ids, { statut: "a_accepter" }),
    bonsDe(org, ids, { limite: 6 }),
    compterBons(org, ids, `${jour.slice(0, 7)}-01`, jour),
    stockDe(org, sites),
    materielDehors(org, ids),
  ]);
  return { sites, noms: new Map(sites.map((s) => [s.id, nomComplet(s)])), attente, derniers, comptes, alertes: stockSites.filter((l) => l.etat !== "ok"), prets, retards: prets.filter((p) => pretEnRetard(p.retourPrevu, jour)) };
});

/** Les besoins exprimés par le compte, et ceux que son département doit traiter. */
export const besoins = cache(async () => {
  const { org, userId } = await contexte();
  const { acteur } = await accesBesoins();
  const [miens, file] = await Promise.all([mesBesoins(org, userId), acteur.superviser || acteur.serviceIds.length > 0 ? fileDe(org, acteur) : Promise.resolve([])]);
  return { miens, file };
});

export const validations = cache(async () => {
  const { org, droits } = await contexte();
  return etatValidations(org, categoriesVisibles(droits, (d) => moduleOuvert(definitionDroit(d).moduleKey)), 0);
});

/** Ce que le compte voit de l'équipe commerciale. */
export const monEquipe = cache(async () => {
  const { superviser, monCommercialId } = await accesCrm();
  return { superviser, monCommercialId };
});
