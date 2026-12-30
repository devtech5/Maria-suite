import "server-only";

import { fmt, fmtCompact, fmtEntier } from "@/lib/format";
import { variation } from "@/lib/series-mensuelles";
import { avancement, delaiOffreVise, LIBELLE_OBJECTIF, tauxTransformationVise, type CleObjectif } from "@/modules/activite-commerciale/regles";
import { definition, type CleBilan } from "@/modules/bilan/regles";
import { evolution, valeurBilan } from "@/modules/bilan/texte";
import { atteinteObjectif } from "@/modules/commerciaux/calcul";
import { ecartJours } from "@/modules/comptabilite/programme-regles";
import { enRetard as pliEnRetard } from "@/modules/courrier/regles";
import { listerCampagnes } from "@/modules/communication/campagnes";
import { listerConventions, listerSoumissions } from "@/modules/marches/creation";
import { etatDossiers } from "@/modules/personnes/dossier";
import { dureeLisible, indicateursRh } from "@/modules/personnes/tableau-rh";
import { formatJours, heureLocale, jourLocal } from "@/modules/presences/calcul";
import { delaiEnMots } from "@/modules/comptabilite/programme-regles";
import { bilanPlans } from "@/modules/tableaux/architecture";
import { part, type CleIndicateur } from "@/modules/tableaux/composition";
import * as d from "@/modules/tableaux/donnees";
import { etudeJours } from "@/modules/tableaux/objectifs";

import type { ChiffreCle, Ton } from "./socle";
import { symboleDevise } from "@/lib/reglages";

const s = (n: number) => (n > 1 ? "s" : "");
/** Rouge dès qu'il y en a, vert sinon. */
const alarme = (n: number, ton: Ton = "danger"): Ton => (n > 0 ? ton : "valide");

async function activite(cle: CleObjectif): Promise<ChiffreCle> {
  const x = await d.semaineCommerciale();
  const a = x.activite.find((l) => l.cle === cle) ?? { fait: 0, objectif: 0 };
  const taux = avancement(a.fait, a.objectif);
  return {
    libelle: `${LIBELLE_OBJECTIF[cle]} cette semaine`,
    valeur: fmtEntier(a.fait),
    unite: a.objectif > 0 ? `/ ${fmtEntier(a.objectif)}` : undefined,
    detail: a.objectif <= 0 ? "Aucun objectif cette semaine" : x.equipe ? "Objectif de toute l'équipe" : x.fixes ? "Objectif fixé par la Gérance" : "Objectif de la feuille de route",
    taux,
    ton: taux !== null && taux >= 100 ? "valide" : "neutre",
  };
}

/** Un chiffre du bilan général de l'exercice, avec son point précédent. */
async function duBilan(cle: CleBilan): Promise<ChiffreCle> {
  const b = await d.bilan();
  const c = b.chiffres.find((x) => x.cle === cle)!;
  return {
    libelle: `${definition(cle).libelle} ${b.periode.exercice}`,
    valeur: valeurBilan(cle, c.valeur),
    unite: definition(cle).unite === "montant" && c.valeur !== null ? symboleDevise() : undefined,
    detail: `${evolution(c)}${c.avant === null ? "" : ` · avant : ${valeurBilan(cle, c.avant)}`}`,
    ton: c.sens === "mieux" ? "valide" : c.sens === "moins_bien" ? "danger" : "neutre",
  };
}

/** Les indicateurs et indices de tête, un par clé de `INDICATEURS`. */
export const CHIFFRES: Record<CleIndicateur, () => Promise<ChiffreCle>> = {
  // ------------------------------------------------------------- bilan
  bilan_chiffre_affaires: () => duBilan("chiffre_affaires"),
  bilan_resultat: () => duBilan("resultat"),
  bilan_tresorerie: () => duBilan("tresorerie"),
  bilan_projets_livres: () => duBilan("projets_livres"),
  bilan_clients_factures: () => duBilan("clients_factures"),
  bilan_effectif: () => duBilan("effectif"),
  // ------------------------------------------------------------ finance
  tresorerie: async () => {
    const { total, soldes } = await d.disponible();
    const banque = soldes.find((x) => x.libelle === "Banque")?.montant ?? 0;
    return { libelle: "Trésorerie disponible", valeur: fmtCompact(total), unite: symboleDevise(), detail: `dont ${fmtCompact(banque)} en banque`, ton: total < 0 ? "danger" : "neutre" };
  },
  a_declarer: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.fiscales()];
    const proches = liste.filter((e) => ecartJours(jour, e.echeance) <= 30);
    const retard = proches.filter((e) => e.echeance < jour).length;
    return {
      libelle: "À déclarer ou à payer",
      valeur: fmtCompact(proches.reduce((t, e) => t + (e.montant ?? 0), 0)),
      unite: symboleDevise(),
      detail: retard > 0 ? `${retard} échéance${s(retard)} en retard` : proches[0] ? `${proches.length} sous 30 jours, la première ${delaiEnMots(proches[0].echeance, jour).toLowerCase()}` : "Rien sous 30 jours",
      ton: retard > 0 ? "danger" : proches.length > 0 ? "alerte" : "valide",
    };
  },
  masse_salariale: async () => {
    const [p] = await d.periodes();
    if (!p) return { libelle: "Masse salariale", valeur: "0", unite: symboleDevise(), detail: "Aucune paie préparée" };
    return {
      libelle: "Masse salariale",
      valeur: fmtCompact(p.totalBrut + p.totalPatronal),
      unite: symboleDevise(),
      taux: part(p.payes, p.bulletins),
      detail: `${p.payes} salaire${s(p.payes)} payé${s(p.payes)} sur ${p.bulletins}`,
      ton: p.bulletins > 0 && p.payes === p.bulletins ? "valide" : "alerte",
    };
  },
  justificatifs: async () => {
    const j = await d.justificatifs();
    const taux = part(j.avec, j.total);
    return {
      libelle: "Dépenses justifiées",
      valeur: taux === null ? "Aucune" : `${taux} %`,
      taux,
      detail: j.sans > 0 ? `${j.sans} pièce${s(j.sans)} attendue${s(j.sans)}, ${fmtCompact(j.montantSans)} ${symboleDevise()}` : "Toutes les pièces sont là",
      ton: j.sans > 0 ? "alerte" : "valide",
    };
  },
  creances: async () => {
    const { clients } = await d.anciennete();
    const total = clients.reduce((a, b) => a + b, 0);
    const retard = total - clients[0];
    return { libelle: "Dû par les clients", valeur: fmtCompact(total), unite: symboleDevise(), detail: retard > 0 ? `${fmtCompact(retard)} en retard, soit ${part(retard, total)} %` : "Rien en retard", ton: alarme(retard) };
  },
  dettes: async () => {
    const { fournisseurs } = await d.anciennete();
    const total = fournisseurs.reduce((a, b) => a + b, 0);
    const retard = total - fournisseurs[0];
    return { libelle: "Dû aux fournisseurs", valeur: fmtCompact(total), unite: symboleDevise(), detail: retard > 0 ? `${fmtCompact(retard)} en retard, soit ${part(retard, total)} %` : "Rien en retard", ton: alarme(retard) };
  },
  marge_chantiers: async () => {
    const m = await d.margesChantiers();
    const taux = m.tauxBp === null ? null : Math.trunc(m.tauxBp / 100);
    return {
      libelle: "Marge des chantiers",
      valeur: taux === null ? "Aucune" : `${taux} %`,
      detail: m.alertes > 0 ? `${m.alertes} chantier${s(m.alertes)} à surveiller sur ${m.liste.length}` : taux === null ? "Aucune facture, aucune situation" : `${fmtCompact(m.marge)} ${symboleDevise()} sur les chantiers ouverts`,
      ton: m.marge < 0 ? "danger" : m.alertes > 0 ? "alerte" : taux === null ? "neutre" : "valide",
    };
  },
  bons_a_traiter: async () => {
    const j = await d.justificatifs();
    const n = j.aApprouver + j.aDecaisser;
    return { libelle: "Bons de caisse à traiter", valeur: fmtEntier(n), detail: `${j.aApprouver} à approuver, ${j.aDecaisser} à décaisser`, ton: alarme(n, "alerte") };
  },
  fournisseurs_echus: async () => {
    const a = await d.achats();
    return { libelle: "Fournisseurs échus", valeur: fmtCompact(a.montantEchu), unite: symboleDevise(), detail: `${a.facturesEchues} facture${s(a.facturesEchues)} échue${s(a.facturesEchues)}, ${a.aPayerSous7Jours} sous 7 jours`, ton: alarme(a.facturesEchues) };
  },
  budget: async () => {
    const b = await d.budgets();
    return {
      libelle: `Budget ${b.exercice} consommé`,
      valeur: b.taux === null ? "Aucun" : `${b.taux} %`,
      taux: b.taux,
      detail: b.taux === null ? `${b.enCours} budget${s(b.enCours)} à valider` : `${fmtCompact(b.depense)} sur ${fmtCompact(b.prevu)} ${symboleDevise()}`,
      ton: b.taux === null ? "neutre" : b.taux > 100 ? "danger" : b.taux >= 80 ? "alerte" : "valide",
    };
  },

  // ----------------------------------------------------------- commerce
  facture_mois: async () => {
    const { factureHt } = await d.series();
    const v = variation(factureHt);
    return { libelle: "Facturé ce mois", valeur: fmtCompact(factureHt.at(-1) ?? 0), unite: symboleDevise(), detail: v === null ? "Hors taxes" : `${v >= 0 ? "+" : "−"}${Math.abs(v)} % sur le mois dernier`, ton: v === null ? "neutre" : v >= 0 ? "valide" : "danger" };
  },
  pipeline: async () => {
    const { bilan, ouvertes } = await d.affaires();
    return { libelle: "Affaires en cours", valeur: fmtCompact(bilan.ouvert.montant), unite: symboleDevise(), detail: bilan.enRetard > 0 ? `${ouvertes.length} affaire${s(ouvertes.length)}, ${bilan.enRetard} en retard` : `${ouvertes.length} affaire${s(ouvertes.length)}`, ton: bilan.enRetard > 0 ? "alerte" : "neutre" };
  },
  prevision: async () => {
    const { pondere, bilan } = await d.affaires();
    return { libelle: "Prévision de signature", valeur: fmtCompact(pondere), unite: symboleDevise(), taux: part(pondere, bilan.ouvert.montant), detail: "Selon la chance de signer" };
  },
  reussite: async () => {
    const { bilan } = await d.affaires();
    const t = bilan.tauxReussite;
    return { libelle: "Affaires gagnées", valeur: t === null ? "Aucune" : `${t} %`, taux: t, detail: `${bilan.gagneAnnee.nombre} cette année, ${fmtCompact(bilan.gagneAnnee.montant)} ${symboleDevise()}`, ton: t === null ? "neutre" : t >= 50 ? "valide" : "alerte" };
  },
  objectif: async () => {
    const [{ superviser, monCommercialId }, lignes] = [await d.monEquipe(), await d.commissionsDuMois()];
    const vues = superviser ? lignes : lignes.filter((l) => l.commercial.id === monCommercialId);
    const ca = vues.reduce((t, l) => t + l.realisation.caHt, 0);
    const objectif = vues.reduce((t, l) => t + l.commercial.objectifMensuel, 0);
    const bp = atteinteObjectif(ca, objectif);
    const taux = bp === null ? null : Math.round(bp / 100);
    return { libelle: "Objectif du mois", valeur: taux === null ? fmtCompact(ca) : `${taux} %`, unite: taux === null ? symboleDevise() : undefined, taux, detail: taux === null ? "Facturé, aucun objectif fixé" : `${fmtCompact(ca)} sur ${fmtCompact(objectif)} ${symboleDevise()}`, ton: taux === null ? "neutre" : taux >= 80 ? "valide" : "alerte" };
  },
  visites_semaine: () => activite("visitesChantier"),
  rdv_semaine: () => activite("rendezVous"),
  appels_semaine: () => activite("appels"),
  transformation: async () => {
    const { transformation: t, emis } = await d.semaineCommerciale();
    return { libelle: "Devis transformés", valeur: t === null ? "Aucun" : `${t} %`, taux: t, detail: t === null ? "Aucun devis émis en 90 jours" : `Objectif ${tauxTransformationVise()} %, ${emis} devis émis`, ton: t === null ? "neutre" : t >= tauxTransformationVise() ? "valide" : "alerte" };
  },
  delai_offre: async () => {
    const { delaiHeures: h } = await d.semaineCommerciale();
    return { libelle: "Délai de remise d'offre", valeur: h === null ? "Non mesuré" : fmtEntier(h), unite: h === null ? undefined : "h", detail: h === null ? "Rattachez un devis à ses affaires" : `Objectif ${delaiOffreVise()} h au plus`, ton: h === null ? "neutre" : h <= delaiOffreVise() ? "valide" : "danger" };
  },
  marge: async () => {
    const { tauxMarge: t, ca } = await d.semaineCommerciale();
    return { libelle: "Marge brute du mois", valeur: t === null ? "Aucune" : `${t} %`, taux: t, detail: t === null ? "Rien de facturé ce mois" : `Sur ${fmtCompact(ca)} ${symboleDevise()} facturés`, ton: t !== null && t < 0 ? "danger" : "neutre" };
  },
  devis_relance: async () => {
    const liste = (await d.pieces()).filter((p) => p.nature === "devis" && p.statut === "emise");
    const n = liste.filter((p) => p.aRelancer).length;
    return { libelle: "Devis à relancer", valeur: fmtEntier(n), detail: `sur ${liste.length} en attente de réponse`, ton: alarme(n, "alerte") };
  },
  impayes: async () => {
    const liste = (await d.pieces()).filter((p) => p.nature === "facture" && p.enRetard);
    return { libelle: "Factures en retard", valeur: fmtCompact(liste.reduce((t, p) => t + p.netAPayer - p.regle, 0)), unite: symboleDevise(), detail: `${liste.length} facture${s(liste.length)} à encaisser`, ton: alarme(liste.length) };
  },

  // ------------------------------------------------------------- terrain
  projets: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.projets()];
    const actifs = liste.filter((p) => p.statut === "en_cours");
    const retard = actifs.filter((p) => p.fin && p.fin < jour).length;
    return { libelle: "Projets en cours", valeur: fmtEntier(actifs.length), detail: retard > 0 ? `${retard} au-delà de la date de fin` : `${liste.filter((p) => p.statut === "preparation").length} en préparation`, ton: retard > 0 ? "danger" : "neutre" };
  },
  budget_projets: async () => {
    const actifs = (await d.projets()).filter((p) => p.statut === "en_cours" && p.budget);
    const budget = actifs.reduce((t, p) => t + (p.budget ?? 0), 0);
    const taux = part(actifs.reduce((t, p) => t + p.suivi.engage, 0), budget);
    return { libelle: "Budget des chantiers engagé", valeur: taux === null ? "Aucun" : `${taux} %`, taux, detail: `sur ${fmtCompact(budget)} ${symboleDevise()}`, ton: taux === null ? "neutre" : taux > 100 ? "danger" : taux >= 80 ? "alerte" : "valide" };
  },
  fiches_chantier: async () => {
    const liste = await d.suiviChantiers();
    const n = liste.filter((c) => c.aJour).length;
    return { libelle: "Fiches du jour remplies", valeur: `${n} / ${liste.length}`, taux: part(n, liste.length), detail: n === liste.length ? "Tous les chantiers sont à jour" : `${liste.length - n} chantier${s(liste.length - n)} sans fiche aujourd'hui`, ton: n === liste.length ? "valide" : "alerte" };
  },
  effectif_chantier: async () => {
    const liste = (await d.suiviChantiers()).filter((c) => c.aJour);
    return { libelle: "Effectif sur les chantiers", valeur: fmtEntier(liste.reduce((t, c) => t + c.effectif, 0)), detail: `aujourd'hui, ${liste.length} chantier${s(liste.length)} renseigné${s(liste.length)}` };
  },
  depenses_projet: async () => {
    const liste = await d.projets();
    const attente = liste.reduce((t, p) => t + p.suivi.enAttente, 0);
    return { libelle: "Dépenses à approuver", valeur: fmtCompact(attente), unite: symboleDevise(), detail: "Demandes en attente sur les projets", ton: alarme(attente, "alerte") };
  },
  etudes: async () => {
    const liste = await d.etudes();
    const long = liste.filter((e) => e.jours > etudeJours()).length;
    return { libelle: "Projets à l'étude", valeur: fmtEntier(liste.length), taux: part(liste.filter((e) => e.dqe).length, liste.length), detail: long > 0 ? `${long} depuis plus de ${etudeJours()} jours` : `${liste.filter((e) => e.dqe).length} avec leur DQE`, ton: alarme(long, "alerte") };
  },
  plans_en_attente: async () => {
    const b = bilanPlans(await d.plans());
    return { libelle: "Plans en attente d'avis", valeur: fmtEntier(b.enAttente), detail: b.aTransmettre > 0 ? `${b.aTransmettre} encore à transmettre` : "Tous les autres sont transmis", ton: alarme(b.enAttente, "alerte") };
  },
  plans_favorables: async () => {
    const b = bilanPlans(await d.plans());
    const rendus = b.favorables + b.observations + b.refuses;
    const taux = part(b.favorables, rendus);
    return { libelle: "Avis favorables sur plans", valeur: taux === null ? "Aucun avis" : `${taux} %`, taux, detail: `${b.favorables} sur ${rendus} avis rendu${s(rendus)}`, ton: taux === null ? "neutre" : b.refuses > 0 ? "alerte" : "valide" };
  },
  visites_chantier: async () => {
    const v = await d.visitesChantier();
    return {
      libelle: "Visites ce mois",
      valeur: fmtEntier(v.duMois),
      detail: v.aRelire > 0 ? (v.relecteur ? `${v.aRelire} rapport${s(v.aRelire)} à relire` : `${v.aRelire} rapport${s(v.aRelire)} en relecture`) : v.aCorriger > 0 ? `${v.aCorriger} rapport${s(v.aCorriger)} à corriger` : "Aucun rapport en attente",
      ton: v.aRelire + v.aCorriger > 0 ? "alerte" : "neutre",
    };
  },
  notes_calcul: async () => {
    const [{ jour }, notes] = [await d.contexte(), await d.notesCalcul()];
    const duMois = notes.filter((n) => jourLocal(n.creeLe).slice(0, 7) === jour.slice(0, 7)).length;
    const projets = new Set(notes.map((n) => n.projetId)).size;
    return { libelle: "Notes de calcul", valeur: fmtEntier(notes.length), detail: notes.length === 0 ? "Aucune note enregistrée" : `${duMois} ce mois, sur ${projets} projet${s(projets)}` };
  },
  finitions: async () => {
    const lots = await d.finitions();
    const taux = lots.length > 0 ? Math.floor(lots.reduce((n, l) => n + l.taux, 0) / lots.length) : null;
    const finis = lots.filter((l) => l.taux === 100).length;
    return { libelle: "Finitions réalisées", valeur: taux === null ? "Non relevées" : `${taux} %`, taux, detail: lots.length > 0 ? `${finis} lot${s(finis)} terminé${s(finis)} sur ${lots.length}` : "Rien au planning ni en réunion" };
  },
  rapports_chantier: async () => {
    const [chantiers, q, { jour }] = [await d.suiviChantiers(), await d.qualiteChantiers(), await d.contexte()];
    const attendus = chantiers.length * Math.min(6, ecartJours(q.debut, jour) + 1);
    const taux = part(q.rendus.size, attendus);
    return { libelle: "Rapports de la semaine", valeur: taux === null ? "Aucun" : `${Math.min(100, taux)} %`, taux, detail: `${q.rendus.size} rendu${s(q.rendus.size)} sur ${attendus} attendu${s(attendus)}`, ton: taux === null ? "neutre" : taux >= 100 ? "valide" : "alerte" };
  },
  securite_chantier: async () => {
    const q = await d.qualiteChantiers();
    return { libelle: "Équipements de protection", valeur: q.epi === null ? "Non contrôlés" : `${q.epi} %`, taux: q.epi, detail: q.incidents > 0 ? `${q.incidents} incident${s(q.incidents)} en 30 jours` : "Aucun incident en 30 jours", ton: q.incidents > 0 || (q.epi !== null && q.epi < 80) ? "danger" : q.epi === null ? "neutre" : "valide" };
  },
  receptions: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.projets()];
    const proches = liste.filter((p) => p.statut === "en_cours" && p.fin && ecartJours(jour, p.fin) <= 30);
    return { libelle: "Réceptions à préparer", valeur: fmtEntier(proches.length), detail: "Chantiers qui se terminent sous 30 jours", ton: alarme(proches.length, "alerte") };
  },
  missions: async () => {
    const liste = await d.missions();
    const cours = liste.filter((m) => m.statut === "en_cours" || m.statut === "planifiee");
    const retard = cours.filter((m) => m.enRetard).length;
    return { libelle: "Missions ouvertes", valeur: fmtEntier(cours.length), detail: retard > 0 ? `${retard} en retard` : "Aucune en retard", ton: alarme(retard) };
  },

  // ----------------------------------------------------------- personnel
  effectif: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.salaries()];
    const n = liste.filter((e) => e.debut.slice(0, 4) === jour.slice(0, 4)).length;
    return { libelle: "Effectif", valeur: fmtEntier(liste.length), detail: `${n} arrivée${s(n)} cette année` };
  },
  anciennete_equipe: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.salaries()];
    const r = indicateursRh(liste, jour);
    return { libelle: "Ancienneté moyenne", valeur: r.effectif === 0 ? "Aucune" : dureeLisible(r.ancienneteMoyenneMois), detail: r.ageMoyen === null ? "Âge moyen non connu" : `Âge moyen : ${r.ageMoyen} ans` };
  },
  contrats_echeance: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.salaries()];
    const proches = liste.filter((e) => e.fin && ecartJours(jour, e.fin) <= 60);
    const echus = proches.filter((e) => e.fin! < jour).length;
    return { libelle: "Contrats à échéance", valeur: fmtEntier(proches.length), detail: echus > 0 ? `${echus} déjà expiré${s(echus)}` : "Sous 60 jours", ton: echus > 0 ? "danger" : alarme(proches.length, "alerte") };
  },
  pieces_personnel: async () => {
    const { org, jour } = await d.contexte();
    const e = await etatDossiers(org, jour);
    return { libelle: "Pièces du personnel", valeur: fmtEntier(e.expirees + e.bientot), detail: `${e.expirees} expirée${s(e.expirees)}, ${e.bientot} sous 30 jours`, ton: e.expirees > 0 ? "danger" : alarme(e.bientot, "alerte") };
  },
  presents: async () => {
    const { aujourdhui: j } = await d.presence();
    const attendus = j.presents + j.absents + j.attendus;
    return { libelle: "Présents aujourd'hui", valeur: fmtEntier(j.presents), unite: attendus > 0 ? `/ ${attendus}` : undefined, taux: part(j.presents, attendus), detail: j.absents > 0 ? `${j.absents} absent${s(j.absents)}` : `${j.conges + j.permissions} en congé ou permission`, ton: alarme(j.absents, "alerte") };
  },
  retards: async () => {
    const { aujourdhui: j, retardsMois } = await d.presence();
    const mois = retardsMois.reduce((t, r) => t + r.nombre, 0);
    return { libelle: "Retards aujourd'hui", valeur: fmtEntier(j.retards), taux: part(j.retards, j.presents), detail: `${mois} depuis le début du mois`, ton: alarme(j.retards, "alerte") };
  },
  demandes: async () => {
    const liste = await d.demandesEnAttente();
    return { libelle: "Demandes à décider", valeur: fmtEntier(liste.length), detail: "Congés et permissions", ton: alarme(liste.length, "alerte") };
  },
  rapports: async () => {
    const r = await d.rapportsDuJour();
    return { libelle: "Rapports du jour remis", valeur: `${r.remis} / ${r.attendus}`, taux: part(r.remis, r.attendus), detail: r.manquants.length > 0 ? `${r.manquants.length} attendu${s(r.manquants.length)}` : "Tous remis", ton: alarme(r.manquants.length, "alerte") };
  },

  // ------------------------------------------------------------- accueil
  visiteurs: async () => {
    const v = await d.visites();
    return { libelle: "Visiteurs aujourd'hui", valeur: fmtEntier(v.aujourdhui), detail: `${v.presentes.length} dans les locaux` };
  },
  rendez_vous: async () => {
    const v = await d.visites();
    const suivant = v.duJour[0];
    return { libelle: "Visites attendues", valeur: fmtEntier(v.duJour.length), detail: suivant?.attenduLe ? `Prochaine à ${heureLocale(suivant.attenduLe, v.fuseau)}` : "Aucune visite annoncée aujourd'hui" };
  },
  courrier: async () => {
    const [{ jour }, plis] = [await d.contexte(), await d.courrier()];
    const retard = plis.filter((p) => pliEnRetard(p, jour)).length;
    return { libelle: "Courrier à traiter", valeur: fmtEntier(plis.length), detail: retard > 0 ? `${retard} réponse${s(retard)} en retard` : `${plis.filter((p) => p.statut === "enregistre").length} à imputer`, ton: retard > 0 ? "danger" : alarme(plis.length, "alerte") };
  },

  // --------------------------------------------------------------- stock
  stock_valeur: async () => {
    const r = await d.stock();
    return { libelle: "Valeur du stock", valeur: fmtCompact(r.valeur), unite: symboleDevise(), detail: `${r.references} article${s(r.references)} suivi${s(r.references)}` };
  },
  stock_ruptures: async () => {
    const r = await d.stock();
    return { libelle: "Articles disponibles", valeur: `${part(r.references - r.ruptures, r.references) ?? 0} %`, taux: part(r.references - r.ruptures, r.references), detail: r.ruptures > 0 ? `${r.ruptures} en rupture` : "Aucune rupture", ton: alarme(r.ruptures) };
  },
  stock_seuil: async () => {
    const r = await d.stock();
    return { libelle: "Sous le seuil", valeur: fmtEntier(r.sousSeuil), detail: "Articles à recommander", ton: alarme(r.sousSeuil, "alerte") };
  },
  livraisons: async () => {
    const [{ jour }, liste] = [await d.contexte(), await d.commandes()];
    const retard = liste.filter((c) => c.livraisonPrevue && c.livraisonPrevue < jour).length;
    return { libelle: "Livraisons attendues", valeur: fmtEntier(liste.length), detail: retard > 0 ? `${retard} en retard` : "Aucune en retard", ton: alarme(retard) };
  },

  // -------------------------------------------------------------- moyens
  vehicules: async () => {
    const liste = await d.vehicules();
    const n = liste.filter((v) => v.statut === "actif").length;
    return { libelle: "Véhicules en service", valeur: `${n} / ${liste.length}`, taux: part(n, liste.length), detail: `${liste.filter((v) => v.echeancesDepassees > 0).length} avec une échéance dépassée`, ton: n < liste.length ? "alerte" : "valide" };
  },
  carburant: async () => {
    const { montants } = await d.carburantMensuel();
    const v = variation(montants);
    return { libelle: "Carburant du mois", valeur: fmtCompact(montants.at(-1) ?? 0), unite: symboleDevise(), detail: v === null ? "Pas de mois de comparaison" : `${v >= 0 ? "+" : "−"}${Math.abs(v)} % sur le mois dernier`, ton: v !== null && v > 20 ? "alerte" : "neutre" };
  },
  echeances_parc: async () => {
    const liste = await d.echeancesMateriel();
    const n = liste.filter((e) => e.gravite === "depassee").length;
    const p = liste.filter((e) => e.gravite === "proche").length;
    return { libelle: "Entretiens et échéances", valeur: fmtEntier(n + p), detail: n > 0 ? `${n} dépassée${s(n)}` : "Proches, aucune dépassée", ton: n > 0 ? "danger" : alarme(p, "alerte") };
  },
  fournitures: async () => {
    const liste = await d.fournitures();
    const n = liste.filter((f) => f.etat !== "suffisant").length;
    return { libelle: "Fournitures à racheter", valeur: fmtEntier(n), detail: `${liste.filter((f) => f.etat === "rupture").length} en rupture sur ${liste.length}`, ton: alarme(n, "alerte") };
  },

  // -------------------------------------------------------- informatique
  equipements: async () => {
    const liste = await d.equipements();
    return { libelle: "Équipements du parc", valeur: fmtEntier(liste.length), detail: `${fmtCompact(liste.reduce((t, e) => t + e.valeurAcquisition, 0))} ${symboleDevise()} à l'achat` };
  },
  parc_attribue: async () => {
    const liste = await d.equipements();
    const n = liste.filter((e) => e.affecteA).length;
    const taux = part(n, liste.length);
    return { libelle: "Taux d'attribution", valeur: `${taux ?? 0} %`, taux, detail: `${liste.length - n} équipement${s(liste.length - n)} non attribué${s(liste.length - n)}` };
  },
  parc_disponible: async () => {
    const liste = await d.equipements();
    const panne = liste.filter((e) => e.statut !== "actif").length;
    const taux = part(liste.length - panne, liste.length);
    return { libelle: "Taux de disponibilité", valeur: `${taux ?? 0} %`, taux, detail: panne > 0 ? `${panne} en panne ou à l'entretien` : "Tout est en service", ton: panne > 0 ? "alerte" : "valide" };
  },
  parc_garantie: async () => {
    const liste = await d.equipements();
    const n = liste.filter((e) => e.garantie && e.garantie.gravite !== "depassee").length;
    const taux = part(n, liste.length);
    return { libelle: "Sous garantie", valeur: `${taux ?? 0} %`, taux, detail: `${n} équipement${s(n)} couvert${s(n)}`, ton: taux !== null && taux < 50 ? "alerte" : "neutre" };
  },
  licences: async () => {
    const liste = await d.licences();
    const bonnes = liste.filter((l) => l.etat === "conforme" || l.etat === "expire_bientot").length;
    const taux = part(bonnes, liste.length);
    return { libelle: "Licences conformes", valeur: taux === null ? "Aucune" : `${taux} %`, taux, detail: `${liste.length - bonnes} en défaut sur ${liste.length}`, ton: alarme(liste.length - bonnes) };
  },
  abonnements: async () => {
    const liste = (await d.licences()).filter((l) => l.type === "abonnement");
    const proches = liste.filter((l) => l.etat === "expire_bientot" || l.etat === "expiree").length;
    return { libelle: "Packs et abonnements", valeur: fmtCompact(liste.reduce((t, l) => t + l.cout, 0)), unite: symboleDevise(), detail: proches > 0 ? `${proches} à renouveler sur ${liste.length}` : `${liste.length} abonnement${s(liste.length)} à jour`, ton: alarme(proches, "alerte") };
  },

  // ----------------------------------------------------- travail de chacun
  agenda_jour: async () => {
    const x = await d.agendaDirection();
    const suivant = x.aVenir[0];
    return {
      libelle: "Rendez-vous du jour",
      valeur: fmtEntier(x.duJour.length),
      detail: x.replacer.length > 0 ? `${x.replacer.length} à replacer` : suivant && suivant.jour === x.jour ? `Le prochain à ${suivant.heure}` : "Plus rien aujourd'hui",
      ton: x.replacer.length > 0 ? "danger" : "neutre",
    };
  },
  suivi_direction: async () => {
    const x = await d.suiviDirection();
    const taux = part(x.faites, x.actions.length);
    return {
      libelle: "Plan d'action de la semaine",
      valeur: taux === null ? "Vide" : `${taux} %`,
      taux,
      detail: x.enRetard > 0 ? `${x.enRetard} action${s(x.enRetard)} en retard` : taux === null ? "Aucune action inscrite" : `${x.faites} action${s(x.faites)} réalisée${s(x.faites)} sur ${x.actions.length}`,
      ton: x.enRetard > 0 ? "danger" : taux === 100 ? "valide" : "neutre",
    };
  },
  disponibles: async () => {
    const equipe = await d.equipeMaintenant();
    const n = (g: string) => equipe.filter((m) => m.groupe === g).length;
    return { libelle: "Disponibles maintenant", valeur: fmtEntier(n("disponible")), unite: `/ ${equipe.length}`, detail: `${n("occupe")} occupé${s(n("occupe"))}, ${n("dehors")} sorti${s(n("dehors"))}, ${n("absent")} absent${s(n("absent"))}`, taux: part(n("disponible"), equipe.length) };
  },
  comptes: async () => {
    const c = await d.comptes();
    return { libelle: "Comptes utilisés", valeur: fmtEntier(c.vus), unite: `/ ${c.actifs}`, taux: part(c.vus, c.actifs), detail: `Depuis sept jours · ${c.proteges} avec double vérification` };
  },
  mes_taches: async () => {
    const t = await d.mesTaches();
    return { libelle: "Mes tâches à faire", valeur: fmtEntier(t.ouvertes.length), detail: t.enRetard > 0 ? `${t.enRetard} en retard` : "Aucune en retard", ton: alarme(t.enRetard) };
  },
  mes_taches_faites: async () => {
    const t = await d.mesTaches();
    const taux = part(t.aTemps, t.datees);
    return { libelle: "Terminées ce mois", valeur: fmtEntier(t.faitesDuMois), taux, detail: taux === null ? "Aucune tâche datée terminée" : `${taux} % rendues à temps`, ton: taux === null ? "neutre" : taux >= 80 ? "valide" : "alerte" };
  },
  mon_solde_conges: async () => {
    const m = await d.monDossier();
    if (!m?.solde) return { libelle: "Mon solde de congés", valeur: "Aucun", detail: "Compte non lié à une fiche du personnel" };
    return { libelle: "Mon solde de congés", valeur: formatJours(m.solde.solde), detail: m.solde.enAttente > 0 ? `${formatJours(m.solde.enAttente)} en attente de décision` : `${formatJours(m.solde.pris)} pris` };
  },
  reunions: async () => {
    const liste = await d.reunions();
    const p = liste[0];
    return { libelle: "Réunions à venir", valeur: fmtEntier(liste.length), detail: p ? `${p.titre}` : "Aucune réunion prévue" };
  },
  mes_bons: async () => {
    const b = await d.mesBons();
    return { libelle: "Mes bons de caisse", valeur: fmtEntier(b.attente + b.approuves), detail: b.attente + b.approuves > 0 ? `${fmt(b.montant)} ${symboleDevise()} demandés` : "Aucun bon en cours", ton: alarme(b.attente, "alerte") };
  },
  besoins: async () => {
    const { miens, file } = await d.besoins();
    const attente = miens.flatMap((b) => b.lignes).filter((l) => l.statut === "a_traiter").length;
    const aTraiter = file.flatMap((b) => b.lignes).filter((l) => l.statut === "a_traiter").length;
    return file.length > 0
      ? { libelle: "Besoins à traiter", valeur: fmtEntier(aTraiter), detail: "Demandés à votre département", ton: alarme(aTraiter, "alerte") }
      : { libelle: "Mes besoins exprimés", valeur: fmtEntier(attente), detail: "En attente de réponse", ton: alarme(attente, "alerte") };
  },
  magasin_a_accepter: async () => {
    const { attente, sites } = await d.magasin();
    return { libelle: "Bons de magasin à accepter", valeur: fmtEntier(attente.length), detail: sites.length > 0 ? `Sur ${sites.length} site${s(sites.length)}` : "Aucun magasin confié", ton: alarme(attente.length, "alerte") };
  },
  magasin_mouvements: async () => {
    const { comptes } = await d.magasin();
    const total = (sens: string) => comptes.filter((c) => c.sens === sens).reduce((t, c) => t + c.nombre, 0);
    return { libelle: "Entrées et sorties du mois", valeur: `${fmtEntier(total("entree"))} / ${fmtEntier(total("sortie"))}`, detail: "Bons de magasin acceptés" };
  },
  magasin_prets: async () => {
    const { prets, retards } = await d.magasin();
    return { libelle: "Matériel prêté", valeur: fmtEntier(prets.length), detail: retards.length > 0 ? `${retards.length} en retard` : "Aucun retard", ton: retards.length > 0 ? "danger" : "neutre" };
  },
  magasin_alertes: async () => {
    const { alertes } = await d.magasin();
    return { libelle: "Stock de chantier à surveiller", valeur: fmtEntier(alertes.length), detail: "Bientôt épuisé, épuisé ou à vérifier", ton: alarme(alertes.length, "alerte") };
  },
  campagnes: async () => {
    const liste = (await listerCampagnes((await d.contexte()).org)).filter((c) => c.statut === "envoyee");
    const envoyes = liste.reduce((t, c) => t + c.envoyes, 0);
    const taux = part(envoyes, liste.reduce((t, c) => t + c.envoyes + c.echecs, 0));
    return { libelle: "Messages envoyés", valeur: fmtEntier(envoyes), taux, detail: `${liste.length} campagne${s(liste.length)}${taux === null ? "" : `, ${taux} % remis`}`, ton: taux !== null && taux < 90 ? "alerte" : "neutre" };
  },
  marches: async () => {
    const liste = await listerSoumissions((await d.contexte()).org);
    const cours = liste.filter((x) => x.statut === "veille" || x.statut === "en_preparation" || x.statut === "deposee").length;
    const gagnees = liste.filter((x) => x.statut === "gagnee").length;
    const jugees = gagnees + liste.filter((x) => x.statut === "perdue").length;
    const danger = liste.filter((x) => x.enDanger).length;
    return { libelle: "Appels d'offres en cours", valeur: fmtEntier(cours), taux: part(gagnees, jugees), detail: danger > 0 ? `${danger} dossier${s(danger)} incomplet${s(danger)}, date proche` : jugees > 0 ? `${part(gagnees, jugees)} % gagnés` : "Aucun résultat connu", ton: danger > 0 ? "danger" : "neutre" };
  },
  conventions: async () => {
    const liste = await listerConventions((await d.contexte()).org);
    const n = liste.filter((c) => c.etat === "a_renouveler").length;
    return { libelle: "Conventions en vigueur", valeur: fmtEntier(liste.filter((c) => c.etat === "en_vigueur" || c.etat === "a_renouveler").length), detail: n > 0 ? `${n} à renouveler` : "Aucune à renouveler", ton: alarme(n, "alerte") };
  },
};
