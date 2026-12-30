/**
 * Composition du tableau de bord : quels blocs pour quel métier.
 *
 * Demande du propriétaire (29 décembre 2026) : chaque compte a un tableau de
 * bord garni, adapté à son travail, et limité aux modules que ses droits lui
 * ouvrent. Deux règles, sans base ni React :
 *
 *   · le MÉTIER (catégorie du rôle, `categorieDuRole`) choisit le profil :
 *     le titre, les raccourcis, et les blocs dans l'ordre où il en a besoin ;
 *   · les DROITS décident de ce qui s'affiche : un bloc suit le droit de
 *     l'écran d'où viennent ses chiffres, son module ouvert, et le menu du
 *     compte. Un profil ne donne jamais accès à rien.
 *
 * Un rôle composé par l'entreprise, ou un compte dont des droits s'écartent
 * de son métier, reçoit à la suite les autres blocs que ses droits ouvrent :
 * personne n'a un tableau vide.
 */

import { definitionDroit, type Droit } from "@/lib/droits/catalogue";
import { cheminMasque } from "@/lib/navigation";
import { deLaDirection } from "@/lib/reglages";

export interface DefinitionBloc {
  /** L'écran d'où viennent les chiffres : masqué au compte, le bloc l'est aussi. */
  href: string;
  /** Un seul de ces droits suffit. */
  droits: readonly Droit[];
  /** S'ouvre aussi à qui a une équipe dans l'organigramme, pour cette équipe seule. */
  equipe?: boolean;
}

export interface DefinitionCarte extends DefinitionBloc {
  /** Colonnes occupées sur six, sur grand écran. */
  taille: 2 | 3 | 4;
}

const PAIE = ["personnes.paie.preparer", "personnes.paie.valider", "personnes.paie.payer", "personnes.paie.administrer"] as const satisfies readonly Droit[];
const VALIDATION = [
  "tresorerie.bon.approuver",
  "depense.approuver",
  "conges.valider",
  "personnes.paie.valider",
  "budgets.direction.valider",
  "budgets.comptabilite.valider",
] as const satisfies readonly Droit[];

/** Les chiffres de tête, dans l'ordre où ils complètent un profil. */
export const INDICATEURS = {
  tresorerie: { href: "/comptabilite", droits: ["comptabilite.ecriture.consulter"] },
  a_declarer: { href: "/comptabilite", droits: ["comptabilite.fiscalite.declarer"] },
  masse_salariale: { href: "/paie", droits: PAIE },
  justificatifs: { href: "/tresorerie", droits: ["tresorerie.consulter"] },
  bons_a_traiter: { href: "/tresorerie", droits: ["tresorerie.consulter"] },
  fournisseurs_echus: { href: "/achats", droits: ["achats.consulter"] },
  budget: { href: "/budgets", droits: ["budgets.direction.valider", "budgets.comptabilite.valider"] },
  facture_mois: { href: "/commercial/factures", droits: ["commercial.piece.consulter"] },
  pipeline: { href: "/commercial/affaires", droits: ["commercial.prospection.planifier"] },
  prevision: { href: "/commercial/affaires", droits: ["commercial.prospection.planifier"] },
  reussite: { href: "/commercial/affaires", droits: ["commercial.prospection.planifier"] },
  objectif: { href: "/commercial", droits: ["commercial.piece.consulter"] },
  visites_semaine: { href: "/commercial/activite", droits: ["commercial.prospection.planifier"] },
  rdv_semaine: { href: "/commercial/activite", droits: ["commercial.prospection.planifier"] },
  appels_semaine: { href: "/commercial/activite", droits: ["commercial.prospection.planifier"] },
  transformation: { href: "/commercial/affaires", droits: ["commercial.prospection.planifier"] },
  delai_offre: { href: "/commercial/affaires", droits: ["commercial.prospection.planifier"] },
  marge: { href: "/commercial/affaires", droits: ["commercial.prospection.planifier"] },
  devis_relance: { href: "/commercial/factures", droits: ["commercial.piece.consulter"] },
  impayes: { href: "/commercial/factures", droits: ["commercial.piece.consulter"] },
  projets: { href: "/projets", droits: ["projet.consulter"] },
  budget_projets: { href: "/projets", droits: ["projet.consulter"] },
  fiches_chantier: { href: "/projets/suivi", droits: ["projet.consulter"] },
  effectif_chantier: { href: "/projets", droits: ["projet.consulter"] },
  depenses_projet: { href: "/projets", droits: ["projet.consulter"] },
  etudes: { href: "/projets", droits: ["projet.consulter"] },
  rapports_chantier: { href: "/projets/suivi", droits: ["projet.consulter"] },
  securite_chantier: { href: "/projets/journal", droits: ["projet.consulter"] },
  receptions: { href: "/projets", droits: ["projet.consulter"] },
  effectif: { href: "/rh", droits: ["personnes.consulter"] },
  contrats_echeance: { href: "/rh", droits: ["personnes.consulter"] },
  pieces_personnel: { href: "/rh", droits: ["personnes.dossier.consulter"] },
  presents: { href: "/presences", droits: ["presences.consulter"] },
  retards: { href: "/presences", droits: ["presences.consulter"] },
  demandes: { href: "/presences", droits: ["conges.valider"], equipe: true },
  rapports: { href: "/taches", droits: ["taches.rapport.suivre"] },
  visiteurs: { href: "/visiteurs", droits: ["visiteurs.accueillir", "visiteurs.superviser"] },
  rendez_vous: { href: "/visiteurs", droits: ["visiteurs.accueillir", "visiteurs.superviser"] },
  courrier: { href: "/courrier", droits: ["courrier.consulter"] },
  stock_valeur: { href: "/stock", droits: ["stock.article.consulter"] },
  stock_ruptures: { href: "/stock", droits: ["stock.article.consulter"] },
  stock_seuil: { href: "/stock", droits: ["stock.article.consulter"] },
  livraisons: { href: "/achats", droits: ["achats.consulter"] },
  vehicules: { href: "/parc-auto", droits: ["parc_auto.consulter"] },
  carburant: { href: "/parc-auto", droits: ["parc_auto.consulter"] },
  echeances_parc: { href: "/actifs", droits: ["actifs.consulter"] },
  fournitures: { href: "/moyens-generaux", droits: ["moyens_generaux.consulter"] },
  equipements: { href: "/parc-informatique", droits: ["parc_informatique.consulter"] },
  parc_attribue: { href: "/parc-informatique", droits: ["parc_informatique.consulter"] },
  parc_disponible: { href: "/parc-informatique", droits: ["parc_informatique.consulter"] },
  parc_garantie: { href: "/parc-informatique", droits: ["parc_informatique.consulter"] },
  licences: { href: "/parc-informatique/licences", droits: ["parc_informatique.consulter"] },
  abonnements: { href: "/parc-informatique/licences", droits: ["parc_informatique.consulter"] },
  missions: { href: "/missions", droits: ["missions.consulter"] },
  mes_taches: { href: "/taches", droits: ["taches.consulter"] },
  mes_taches_faites: { href: "/taches", droits: ["taches.consulter"] },
  mon_solde_conges: { href: "/presences", droits: ["conges.demander"] },
  reunions: { href: "/meeting", droits: ["meeting.participer"] },
  mes_bons: { href: "/tresorerie/caisse", droits: ["tresorerie.bon.demander"] },
  besoins: { href: "/besoins", droits: ["besoins.exprimer"] },
  magasin_a_accepter: { href: "/magasin/bons", droits: ["magasin.utiliser"] },
  magasin_mouvements: { href: "/magasin/bons", droits: ["magasin.utiliser"] },
  magasin_prets: { href: "/magasin/materiel", droits: ["magasin.utiliser"] },
  magasin_alertes: { href: "/magasin/stock", droits: ["magasin.utiliser"] },
  campagnes: { href: "/communication", droits: ["communication.consulter"] },
  marches: { href: "/marches", droits: ["marches.consulter"] },
  conventions: { href: "/marches/conventions", droits: ["marches.consulter"] },
  bilan_chiffre_affaires: { href: "/bilan", droits: ["bilan.consulter"] },
  bilan_resultat: { href: "/bilan", droits: ["bilan.consulter"] },
  bilan_tresorerie: { href: "/bilan", droits: ["bilan.consulter"] },
  bilan_projets_livres: { href: "/bilan", droits: ["bilan.consulter"] },
  bilan_clients_factures: { href: "/bilan", droits: ["bilan.consulter"] },
  bilan_effectif: { href: "/bilan", droits: ["bilan.consulter"] },
  plans_en_attente: { href: "/transmissions", droits: ["transmissions.emettre"] },
  plans_favorables: { href: "/transmissions", droits: ["transmissions.emettre"] },
  finitions: { href: "/projets", droits: ["projet.consulter"] },
  creances: { href: "/comptabilite", droits: ["comptabilite.ecriture.consulter"] },
  dettes: { href: "/comptabilite", droits: ["comptabilite.ecriture.consulter"] },
  marge_chantiers: { href: "/comptabilite/chantiers", droits: ["comptabilite.ecriture.consulter"] },
  visites_chantier: { href: "/projets/visites", droits: ["projet.consulter"] },
  notes_calcul: { href: "/calculs", droits: ["calculs.utiliser"] },
  anciennete_equipe: { href: "/rh", droits: ["personnes.consulter"] },
  agenda_jour: { href: "/planning/agenda", droits: ["planning.direction.gerer"] },
  suivi_direction: { href: "/planning/agenda/suivi", droits: ["planning.direction.gerer"] },
  disponibles: { href: "/planning", droits: ["planning.equipe.consulter"] },
  comptes: { href: "/membres", droits: ["organisation.membre.gerer"] },
} as const satisfies Record<string, DefinitionBloc>;

export type CleIndicateur = keyof typeof INDICATEURS;

/** Les cartes : graphiques, listes et avancements. */
export const CARTES = {
  flux: { taille: 4, href: "/tresorerie", droits: ["tresorerie.consulter"] },
  echeances_fiscales: { taille: 2, href: "/comptabilite", droits: ["comptabilite.fiscalite.declarer"] },
  paie: { taille: 2, href: "/paie", droits: PAIE },
  pieces_justificatives: { taille: 2, href: "/tresorerie", droits: ["tresorerie.consulter"] },
  budgets: { taille: 2, href: "/budgets", droits: ["budgets.direction.valider", "budgets.comptabilite.valider"] },
  anciennete: { taille: 2, href: "/comptabilite", droits: ["comptabilite.ecriture.consulter"] },
  depenses_nature: { taille: 2, href: "/tresorerie", droits: ["tresorerie.consulter"] },
  programme: { taille: 2, href: "/comptabilite", droits: ["comptabilite.ecriture.enregistrer"] },
  operations: { taille: 2, href: "/tresorerie", droits: ["tresorerie.consulter"] },
  facture_encaisse: { taille: 4, href: "/commercial/factures", droits: ["commercial.piece.consulter"] },
  semaine_commerciale: { taille: 4, href: "/commercial/activite", droits: ["commercial.prospection.planifier"] },
  performance_commerciale: { taille: 2, href: "/commercial/affaires", droits: ["commercial.prospection.planifier"] },
  affaires: { taille: 3, href: "/commercial/affaires", droits: ["commercial.prospection.planifier"] },
  relances: { taille: 3, href: "/commercial/affaires", droits: ["commercial.prospection.planifier"] },
  devis: { taille: 2, href: "/commercial/factures", droits: ["commercial.piece.consulter"] },
  projets_clients: { taille: 2, href: "/commercial/affaires", droits: ["commercial.prospection.planifier"] },
  prospection: { taille: 2, href: "/commercial/prospection", droits: ["commercial.prospection.planifier"] },
  meilleurs_clients: { taille: 2, href: "/commercial/factures", droits: ["commercial.piece.consulter"] },
  encaissements: { taille: 2, href: "/commercial/factures", droits: ["commercial.piece.consulter"] },
  equipe_jour: { taille: 2, href: "/presences", droits: ["presences.consulter"] },
  presence_jours: { taille: 2, href: "/presences", droits: ["presences.consulter"] },
  retards_mois: { taille: 2, href: "/presences", droits: ["presences.consulter"] },
  demandes: { taille: 2, href: "/presences", droits: ["conges.valider"], equipe: true },
  absences: { taille: 2, href: "/presences", droits: ["presences.consulter"] },
  visites: { taille: 2, href: "/visiteurs", droits: ["visiteurs.accueillir", "visiteurs.superviser"] },
  visiteurs_jours: { taille: 2, href: "/visiteurs", droits: ["visiteurs.accueillir", "visiteurs.superviser"] },
  courrier: { taille: 2, href: "/courrier", droits: ["courrier.consulter"] },
  effectif_service: { taille: 2, href: "/rh", droits: ["personnes.consulter"] },
  contrats: { taille: 2, href: "/rh", droits: ["personnes.consulter"] },
  echeances_rh: { taille: 2, href: "/rh", droits: ["personnes.consulter"] },
  rapports: { taille: 2, href: "/taches", droits: ["taches.rapport.suivre"] },
  projets: { taille: 3, href: "/projets", droits: ["projet.consulter"] },
  suivi_chantiers: { taille: 3, href: "/projets/suivi", droits: ["projet.consulter"] },
  etudes: { taille: 3, href: "/projets", droits: ["projet.consulter"] },
  rapports_chantier: { taille: 3, href: "/projets/suivi", droits: ["projet.consulter"] },
  securite_chantier: { taille: 2, href: "/projets/journal", droits: ["projet.consulter"] },
  receptions: { taille: 2, href: "/projets", droits: ["projet.consulter"] },
  statut_projets: { taille: 2, href: "/projets", droits: ["projet.consulter"] },
  missions: { taille: 2, href: "/missions", droits: ["missions.consulter"] },
  reapprovisionnement: { taille: 3, href: "/stock", droits: ["stock.article.consulter"] },
  mouvements_stock: { taille: 3, href: "/stock", droits: ["stock.article.consulter"] },
  depots: { taille: 2, href: "/stock", droits: ["stock.article.consulter"] },
  commandes: { taille: 2, href: "/achats", droits: ["achats.consulter"] },
  carburant: { taille: 2, href: "/parc-auto", droits: ["parc_auto.consulter"] },
  echeances_parc: { taille: 2, href: "/actifs", droits: ["actifs.consulter"] },
  echeances_vehicules: { taille: 2, href: "/parc-auto", droits: ["parc_auto.consulter"] },
  equipements: { taille: 2, href: "/parc-informatique", droits: ["parc_informatique.consulter"] },
  parc_etat: { taille: 2, href: "/parc-informatique", droits: ["parc_informatique.consulter"] },
  garanties: { taille: 2, href: "/parc-informatique", droits: ["parc_informatique.consulter"] },
  licences: { taille: 3, href: "/parc-informatique/licences", droits: ["parc_informatique.consulter"] },
  abonnements: { taille: 3, href: "/parc-informatique/licences", droits: ["parc_informatique.consulter"] },
  fournitures: { taille: 2, href: "/moyens-generaux", droits: ["moyens_generaux.consulter"] },
  validations: { taille: 2, href: "/validations", droits: VALIDATION },
  taches_equipe: { taille: 2, href: "/taches", droits: ["taches.attribuer"] },
  mes_taches: { taille: 2, href: "/taches", droits: ["taches.consulter"] },
  reunions: { taille: 2, href: "/meeting", droits: ["meeting.participer"] },
  mes_rapports: { taille: 2, href: "/taches", droits: ["taches.consulter"] },
  ma_presence: { taille: 2, href: "/presences", droits: ["conges.demander"] },
  mes_bons: { taille: 2, href: "/tresorerie/caisse", droits: ["tresorerie.bon.demander"] },
  mes_demandes: { taille: 2, href: "/presences", droits: ["conges.demander"] },
  a_signer: { taille: 2, href: "/signatures", droits: ["documents.signature.signer"] },
  besoins: { taille: 2, href: "/besoins", droits: ["besoins.exprimer"] },
  magasin_sites: { taille: 3, href: "/magasin", droits: ["magasin.utiliser"] },
  magasin_bons: { taille: 3, href: "/magasin/bons", droits: ["magasin.utiliser"] },
  magasin_prets: { taille: 3, href: "/magasin/materiel", droits: ["magasin.utiliser"] },
  magasin_alertes: { taille: 3, href: "/magasin/stock", droits: ["magasin.utiliser"] },
  anniversaires: { taille: 2, href: "/anniversaires", droits: ["planning.utiliser"] },
  campagnes: { taille: 3, href: "/communication", droits: ["communication.consulter"] },
  marches: { taille: 3, href: "/marches", droits: ["marches.consulter"] },
  conventions: { taille: 3, href: "/marches/conventions", droits: ["marches.consulter"] },
  bilan_chiffre_affaires: { taille: 4, href: "/bilan", droits: ["bilan.consulter"] },
  bilan_tendance: { taille: 2, href: "/bilan", droits: ["bilan.consulter"] },
  bilan_ameliore: { taille: 2, href: "/bilan", droits: ["bilan.consulter"] },
  bilan_recule: { taille: 2, href: "/bilan", droits: ["bilan.consulter"] },
  bilan_projets: { taille: 2, href: "/bilan", droits: ["bilan.consulter"] },
  finitions: { taille: 3, href: "/projets", droits: ["projet.consulter"] },
  plans: { taille: 3, href: "/transmissions", droits: ["transmissions.emettre"] },
  chantiers_marge: { taille: 3, href: "/comptabilite/chantiers", droits: ["comptabilite.ecriture.consulter"] },
  equipe_commerciale: { taille: 3, href: "/commercial/activite", droits: ["commercial.prospection.superviser"] },
  visites_chantier: { taille: 2, href: "/projets/visites", droits: ["projet.consulter"] },
  notes_calcul: { taille: 2, href: "/calculs", droits: ["calculs.utiliser"] },
  profil_effectif: { taille: 2, href: "/rh", droits: ["personnes.consulter"] },
  agenda_jour: { taille: 3, href: "/planning/agenda", droits: ["planning.direction.gerer"] },
  suivi_direction: { taille: 3, href: "/planning/agenda/suivi", droits: ["planning.direction.gerer"] },
  equipe_maintenant: { taille: 2, href: "/planning", droits: ["planning.equipe.consulter"] },
  comptes: { taille: 2, href: "/membres", droits: ["organisation.membre.gerer"] },
} as const satisfies Record<string, DefinitionCarte>;

export type CleCarte = keyof typeof CARTES;

export interface Raccourci {
  href: string;
  libelle: string;
  droit: Droit;
}

const RACCOURCIS = {
  ecriture: { href: "/comptabilite/ecritures", libelle: "Écritures", droit: "comptabilite.ecriture.enregistrer" },
  tva: { href: "/comptabilite/fiscalite", libelle: "Déclarer la TVA", droit: "comptabilite.fiscalite.declarer" },
  paie: { href: "/paie", libelle: "Préparer la paie", droit: "personnes.paie.preparer" },
  bon: { href: "/tresorerie/caisse", libelle: "Bon de caisse", droit: "tresorerie.bon.demander" },
  fournisseur: { href: "/achats/dettes", libelle: "Payer un fournisseur", droit: "achats.reglement.payer" },
  dossier: { href: "/comptabilite/dossiers", libelle: "Dossier mensuel", droit: "comptabilite.ecriture.consulter" },
  affaire: { href: "/commercial/affaires", libelle: "Affaires", droit: "commercial.prospection.planifier" },
  devis: { href: "/commercial/factures", libelle: "Devis et factures", droit: "commercial.piece.gerer" },
  prospect: { href: "/commercial/prospection", libelle: "Prospection", droit: "commercial.prospection.planifier" },
  client: { href: "/commercial", libelle: "Clients", droit: "tiers.fiche.consulter" },
  visiteur: { href: "/visiteurs", libelle: "Enregistrer un visiteur", droit: "visiteurs.accueillir" },
  courrier: { href: "/courrier", libelle: "Enregistrer un courrier", droit: "courrier.enregistrer" },
  journee: { href: "/presences/saisie", libelle: "Saisir une journée", droit: "presences.pointage.administrer" },
  permission: { href: "/presences/permissions", libelle: "Permissions", droit: "conges.demander" },
  conge: { href: "/presences/conges", libelle: "Congés", droit: "conges.demander" },
  registre: { href: "/presences/registre", libelle: "Registre de présence", droit: "presences.consulter" },
  collaborateurs: { href: "/rh", libelle: "Collaborateurs", droit: "personnes.salarie.gerer" },
  contrat: { href: "/rh/contrats", libelle: "Contrats de travail", droit: "personnes.dossier.consulter" },
  rapports_equipe: { href: "/taches/rapports", libelle: "Rapports du jour", droit: "taches.rapport.suivre" },
  projet: { href: "/projets", libelle: "Projets", droit: "projet.consulter" },
  suivi: { href: "/projets/suivi", libelle: "Suivi des travaux", droit: "projet.consulter" },
  journal: { href: "/projets/journal", libelle: "Journal de chantier", droit: "projet.consulter" },
  calcul: { href: "/calculs", libelle: "Calculs chantier", droit: "calculs.utiliser" },
  plan: { href: "/transmissions", libelle: "Transmettre un plan", droit: "transmissions.emettre" },
  mission: { href: "/missions", libelle: "Missions", droit: "missions.consulter" },
  bon_entree: { href: "/magasin/bons/nouveau?sens=entree", libelle: "Bon d'entrée", droit: "magasin.utiliser" },
  bon_sortie: { href: "/magasin/bons/nouveau?sens=sortie", libelle: "Bon de sortie", droit: "magasin.utiliser" },
  stock_chantier: { href: "/magasin/stock", libelle: "Stock des chantiers", droit: "magasin.utiliser" },
  mouvement: { href: "/stock/mouvements", libelle: "Mouvement de stock", droit: "stock.mouvement.saisir" },
  reappro: { href: "/stock/reapprovisionnement", libelle: "Réapprovisionnement", droit: "stock.article.consulter" },
  commande: { href: "/achats", libelle: "Commandes", droit: "achats.consulter" },
  vehicule: { href: "/parc-auto", libelle: "Véhicules", droit: "parc_auto.consulter" },
  plein: { href: "/parc-auto/carburant", libelle: "Saisir un plein", droit: "parc_auto.carburant.saisir" },
  materiel: { href: "/actifs", libelle: "Matériels", droit: "actifs.consulter" },
  equipement: { href: "/parc-informatique", libelle: "Équipements", droit: "parc_informatique.consulter" },
  licence: { href: "/parc-informatique/licences", libelle: "Licences", droit: "parc_informatique.consulter" },
  utilisateur: { href: "/membres", libelle: "Utilisateurs", droit: "organisation.membre.gerer" },
  agenda: { href: "/planning/agenda", get libelle() { return `Agenda ${deLaDirection()}`; }, droit: "planning.direction.gerer" },
  message: { href: "/communication", libelle: "Messages groupés", droit: "communication.campagne.gerer" },
  rapports: { href: "/rapports", libelle: "Rapports", droit: "rapports.consulter" },
  bilan: { href: "/bilan", libelle: "Bilan", droit: "bilan.consulter" },
  marche: { href: "/marches", libelle: "Appels d'offres", droit: "marches.consulter" },
  convention: { href: "/marches/conventions", libelle: "Conventions", droit: "marches.consulter" },
  marges: { href: "/comptabilite/chantiers", libelle: "Marge des chantiers", droit: "comptabilite.ecriture.consulter" },
  visite: { href: "/projets/visites", libelle: "Rapports de visite", droit: "projet.consulter" },
  suivi_direction: { href: "/planning/agenda/suivi", libelle: "Plan d'action", droit: "planning.direction.gerer" },
  planning: { href: "/planning", libelle: "Planning", droit: "planning.equipe.consulter" },
  organigramme: { href: "/rh/organigramme", libelle: "Organigramme", droit: "personnes.consulter" },
  budget: { href: "/budgets", libelle: "Budgets", droit: "budgets.consulter" },
  tache: { href: "/taches", libelle: "Mes tâches", droit: "taches.consulter" },
  mon_rapport: { href: "/taches/rapport", libelle: "Mon rapport du jour", droit: "taches.consulter" },
  besoin: { href: "/besoins", libelle: "Exprimer un besoin", droit: "besoins.exprimer" },
} as const satisfies Record<string, Raccourci>;

export type CleRaccourci = keyof typeof RACCOURCIS;

export interface Profil {
  /** Le titre après « Tableau de bord ». */
  titre: string;
  /** Catégories de rôle (`categorieDuRole`) qui le reçoivent. */
  categories: readonly string[];
  raccourcis: readonly CleRaccourci[];
  indicateurs: readonly CleIndicateur[];
  cartes: readonly CleCarte[];
}

export const PROFILS = {
  direction: {
    titre: "Direction",
    categories: ["proprietaire", "pdg", "direction", "gerant"],
    raccourcis: ["bilan", "rapports", "budget", "bon", "devis", "projet", "utilisateur"],
    indicateurs: ["tresorerie", "facture_mois", "a_declarer", "fournisseurs_echus", "impayes", "budget", "pipeline", "projets", "presents", "effectif", "demandes", "masse_salariale"],
    cartes: ["flux", "validations", "facture_encaisse", "budgets", "affaires", "projets", "echeances_fiscales", "equipe_jour", "taches_equipe", "encaissements", "depenses_nature", "rapports", "operations", "anciennete", "effectif_service", "echeances_rh"],
  },
  associes: {
    titre: "Associés",
    categories: ["associe"],
    raccourcis: ["bilan"],
    indicateurs: ["bilan_chiffre_affaires", "bilan_resultat", "bilan_tresorerie", "bilan_projets_livres", "bilan_clients_factures", "bilan_effectif"],
    cartes: ["bilan_chiffre_affaires", "bilan_tendance", "bilan_ameliore", "bilan_recule", "bilan_projets", "reunions"],
  },
  comptable: {
    titre: "Comptabilité",
    categories: ["comptable", "analyse"],
    raccourcis: ["ecriture", "tva", "paie", "bon", "fournisseur", "dossier"],
    indicateurs: ["tresorerie", "a_declarer", "masse_salariale", "justificatifs", "fournisseurs_echus", "budget"],
    cartes: ["flux", "echeances_fiscales", "paie", "pieces_justificatives", "budgets", "anciennete", "depenses_nature", "programme", "validations", "operations", "encaissements", "mes_taches"],
  },
  // DAF, directeur financier, trésorier : ce que tient la comptable, vu de
  // plus haut. Créances, dettes, marge des chantiers et décisions en tête.
  direction_financiere: {
    titre: "Direction financière",
    categories: ["finance"],
    raccourcis: ["marges", "budget", "dossier", "fournisseur", "paie", "tva", "rapports"],
    indicateurs: ["tresorerie", "creances", "dettes", "marge_chantiers", "a_declarer", "masse_salariale", "budget", "justificatifs", "bons_a_traiter", "disponibles", "mes_taches", "reunions"],
    cartes: ["flux", "validations", "chantiers_marge", "anciennete", "budgets", "echeances_fiscales", "depenses_nature", "paie", "pieces_justificatives", "operations", "programme", "mes_taches"],
  },
  caisse: {
    titre: "Caisse",
    categories: ["caisse"],
    raccourcis: ["bon", "tache", "mon_rapport", "conge"],
    indicateurs: ["bons_a_traiter", "justificatifs", "mes_bons", "mes_taches", "mon_solde_conges", "reunions"],
    cartes: ["flux", "pieces_justificatives", "operations", "depenses_nature", "mes_taches"],
  },
  commercial: {
    titre: "Commercial",
    categories: ["commercial"],
    raccourcis: ["affaire", "devis", "prospect", "client", "tache"],
    indicateurs: ["pipeline", "prevision", "objectif", "transformation", "reussite", "marge", "visites_semaine", "rdv_semaine", "appels_semaine", "delai_offre", "devis_relance", "impayes"],
    cartes: ["semaine_commerciale", "performance_commerciale", "affaires", "relances", "facture_encaisse", "devis", "projets_clients", "prospection", "meilleurs_clients", "encaissements", "mes_taches", "reunions"],
  },
  direction_commerciale: {
    titre: "Direction commerciale",
    categories: ["direction_commerciale"],
    raccourcis: ["affaire", "devis", "prospect", "client", "rapports_equipe", "tache"],
    indicateurs: ["pipeline", "prevision", "objectif", "facture_mois", "transformation", "marge", "impayes", "devis_relance", "visites_semaine", "rdv_semaine", "delai_offre", "reussite"],
    cartes: ["semaine_commerciale", "performance_commerciale", "equipe_commerciale", "affaires", "relances", "facture_encaisse", "devis", "meilleurs_clients", "encaissements", "prospection", "projets_clients", "mes_taches"],
  },
  // Qui assiste la direction : l'agenda et le plan d'action d'abord, puis le
  // courrier, les visiteurs et qui est joignable.
  assistanat: {
    titre: "Assistanat",
    categories: ["assistance_direction", "secretariat", "secretaire"],
    raccourcis: ["agenda", "suivi_direction", "courrier", "visiteur", "planning", "tache", "conge"],
    indicateurs: ["agenda_jour", "suivi_direction", "demandes", "courrier", "visiteurs", "disponibles", "rendez_vous", "mes_taches", "mes_taches_faites", "reunions", "mon_solde_conges", "besoins"],
    cartes: ["agenda_jour", "suivi_direction", "demandes", "equipe_maintenant", "taches_equipe", "courrier", "visites", "a_signer", "reunions", "mes_taches", "plans", "visiteurs_jours", "anniversaires", "mes_rapports"],
  },
  accueil: {
    titre: "Accueil",
    categories: ["reception", "accueil_securite", "securite", "protocole"],
    raccourcis: ["agenda", "visiteur", "courrier", "journee", "permission", "conge", "registre"],
    indicateurs: ["presents", "retards", "visiteurs", "rendez_vous", "demandes", "courrier"],
    cartes: ["equipe_jour", "presence_jours", "visiteurs_jours", "visites", "demandes", "courrier", "absences", "retards_mois", "a_signer", "mes_taches", "reunions", "equipe_maintenant"],
  },
  rh: {
    titre: "Ressources humaines",
    categories: ["responsable_rh", "rh"],
    raccourcis: ["collaborateurs", "contrat", "conge", "permission", "paie", "rapports_equipe"],
    indicateurs: ["effectif", "presents", "retards", "demandes", "contrats_echeance", "pieces_personnel"],
    cartes: ["equipe_jour", "demandes", "echeances_rh", "effectif_service", "contrats", "presence_jours", "paie", "rapports", "absences", "retards_mois", "mes_taches"],
  },
  direction_rh: {
    titre: "Direction des ressources humaines",
    categories: ["direction_rh"],
    raccourcis: ["collaborateurs", "organigramme", "contrat", "conge", "permission", "rapports_equipe", "registre"],
    indicateurs: ["effectif", "anciennete_equipe", "presents", "retards", "demandes", "contrats_echeance", "pieces_personnel", "rapports", "disponibles", "mes_taches", "reunions", "besoins"],
    cartes: ["equipe_jour", "demandes", "echeances_rh", "effectif_service", "profil_effectif", "contrats", "presence_jours", "retards_mois", "absences", "rapports", "equipe_maintenant", "mes_taches"],
  },
  terrain: {
    titre: "Projets et chantiers",
    categories: ["chef_projet", "projet"],
    raccourcis: ["projet", "suivi", "journal", "calcul", "mission", "bon"],
    indicateurs: ["projets", "budget_projets", "demandes", "fiches_chantier", "effectif_chantier", "depenses_projet", "missions", "rapports_chantier", "receptions", "etudes", "securite_chantier", "mes_taches"],
    cartes: ["projets", "suivi_chantiers", "statut_projets", "demandes", "etudes", "rapports_chantier", "missions", "securite_chantier", "receptions", "taches_equipe", "mes_taches", "reunions", "affaires", "relances"],
  },
  // Chez MARIA GROUP, l'architecte d'intérieur est aussi technicien BTP et
  // chef de projet (29 décembre 2026) : la vue d'ensemble du responsable
  // projet, avec ses plans, ses finitions et le quotidien du technicien.
  architecte_interieur: {
    titre: "Projets et architecture d'intérieur",
    categories: ["architecture_interieure"],
    raccourcis: ["projet", "plan", "suivi", "journal", "calcul", "bon"],
    indicateurs: ["projets", "budget_projets", "depenses_projet", "etudes", "receptions", "missions", "plans_en_attente", "plans_favorables", "finitions", "rapports_chantier", "effectif_chantier", "securite_chantier"],
    cartes: ["projets", "suivi_chantiers", "plans", "finitions", "etudes", "rapports_chantier", "statut_projets", "receptions", "securite_chantier", "missions", "mes_taches", "reunions"],
  },
  direction_technique: {
    titre: "Direction technique",
    categories: ["direction_technique"],
    raccourcis: ["projet", "suivi", "journal", "visite", "mission", "calcul", "plan"],
    indicateurs: ["projets", "budget_projets", "depenses_projet", "etudes", "rapports_chantier", "effectif_chantier", "securite_chantier", "receptions", "visites_chantier", "notes_calcul", "missions", "plans_en_attente"],
    cartes: ["projets", "suivi_chantiers", "etudes", "rapports_chantier", "taches_equipe", "visites_chantier", "securite_chantier", "receptions", "statut_projets", "notes_calcul", "plans", "missions"],
  },
  architecture: {
    titre: "Architecture et bureau d'études",
    categories: ["architecture"],
    raccourcis: ["projet", "plan", "calcul", "visite", "suivi", "mission"],
    indicateurs: ["etudes", "projets", "plans_en_attente", "plans_favorables", "notes_calcul", "visites_chantier", "finitions", "receptions", "rapports_chantier", "missions", "mes_taches", "reunions"],
    cartes: ["plans", "etudes", "notes_calcul", "visites_chantier", "statut_projets", "projets", "suivi_chantiers", "finitions", "receptions", "missions", "mes_taches", "reunions"],
  },
  qhse: {
    titre: "Qualité, hygiène, sécurité et environnement",
    categories: ["qhse"],
    raccourcis: ["journal", "suivi", "visite", "projet", "mission", "besoin"],
    indicateurs: ["securite_chantier", "effectif_chantier", "rapports_chantier", "visites_chantier", "receptions", "projets"],
    cartes: ["securite_chantier", "receptions", "visites_chantier", "rapports_chantier", "suivi_chantiers", "statut_projets", "missions", "besoins", "mes_taches", "reunions", "mes_rapports", "plans"],
  },
  mines: {
    titre: "Mines et géologie",
    categories: ["mines"],
    raccourcis: ["projet", "visite", "mission", "plan", "calcul", "besoin"],
    indicateurs: ["projets", "visites_chantier", "missions", "etudes", "plans_en_attente", "effectif_chantier"],
    cartes: ["projets", "etudes", "visites_chantier", "missions", "statut_projets", "plans", "rapports_chantier", "besoins", "mes_taches", "reunions", "mes_rapports"],
  },
  technicien: {
    titre: "Technique et chantiers",
    categories: ["chantier", "etudes"],
    raccourcis: ["suivi", "journal", "calcul", "projet", "mission", "besoin"],
    indicateurs: ["etudes", "projets", "rapports_chantier", "effectif_chantier", "securite_chantier", "receptions"],
    cartes: ["suivi_chantiers", "rapports_chantier", "etudes", "securite_chantier", "receptions", "statut_projets", "missions", "besoins", "taches_equipe", "echeances_parc", "mes_taches", "reunions"],
  },
  magasinier: {
    titre: "Magasins de chantier",
    categories: ["magasinier"],
    raccourcis: ["bon_entree", "bon_sortie", "stock_chantier", "tache", "besoin"],
    indicateurs: ["magasin_a_accepter", "magasin_mouvements", "magasin_prets", "magasin_alertes", "mes_taches", "besoins"],
    cartes: ["magasin_bons", "magasin_alertes", "magasin_prets", "magasin_sites", "mes_taches", "besoins", "mes_demandes"],
  },
  stock: {
    titre: "Stock et achats",
    categories: ["achats"],
    raccourcis: ["mouvement", "reappro", "commande", "bon", "tache"],
    indicateurs: ["stock_valeur", "stock_ruptures", "stock_seuil", "livraisons", "mes_taches", "mes_bons"],
    cartes: ["reapprovisionnement", "mouvements_stock", "depots", "commandes", "mes_taches", "besoins", "mes_demandes"],
  },
  conduite: {
    titre: "Véhicules et livraisons",
    categories: ["conduite"],
    raccourcis: ["plein", "vehicule", "mission", "bon", "besoin"],
    indicateurs: ["vehicules", "carburant", "missions", "mes_taches", "mes_bons", "besoins"],
    cartes: ["carburant", "echeances_vehicules", "missions", "mes_taches", "mes_bons", "ma_presence", "mes_rapports", "besoins", "mes_demandes"],
  },
  maintenance: {
    titre: "Maintenance",
    categories: ["maintenance"],
    raccourcis: ["materiel", "mission", "besoin", "bon", "mon_rapport"],
    indicateurs: ["echeances_parc", "fournitures", "missions", "mes_taches", "besoins", "mes_bons"],
    cartes: ["echeances_parc", "missions", "fournitures", "besoins", "mes_taches", "mes_rapports", "ma_presence", "mes_bons", "mes_demandes"],
  },
  logistique: {
    titre: "Logistique et moyens généraux",
    categories: ["logistique"],
    raccourcis: ["vehicule", "plein", "materiel", "bon", "besoin"],
    indicateurs: ["vehicules", "carburant", "echeances_parc", "fournitures", "equipements", "besoins"],
    cartes: ["carburant", "echeances_vehicules", "echeances_parc", "fournitures", "equipements", "besoins", "missions", "mes_taches"],
  },
  // DSI, RSI et responsable informatique : le parc et ses coûts, puis les
  // comptes de l'application pour qui les administre.
  direction_informatique: {
    titre: "Systèmes d'information",
    categories: ["responsable_informatique", "informatique_communication", "direction_informatique"],
    raccourcis: ["equipement", "licence", "utilisateur", "message", "besoin", "tache"],
    indicateurs: ["equipements", "parc_attribue", "parc_disponible", "parc_garantie", "licences", "abonnements", "comptes", "besoins", "disponibles", "mes_taches", "mes_taches_faites", "reunions"],
    cartes: ["equipements", "parc_etat", "garanties", "licences", "abonnements", "comptes", "besoins", "taches_equipe", "mes_taches", "campagnes", "validations", "fournitures", "a_signer", "reunions"],
  },
  informatique: {
    titre: "Informatique",
    categories: ["informatique"],
    raccourcis: ["equipement", "licence", "utilisateur", "message", "besoin"],
    indicateurs: ["equipements", "parc_attribue", "parc_disponible", "parc_garantie", "licences", "abonnements"],
    cartes: ["equipements", "parc_etat", "garanties", "licences", "abonnements", "besoins", "taches_equipe", "mes_taches", "campagnes", "validations", "fournitures", "a_signer", "reunions"],
  },
  financement: {
    titre: "Recherche de financement",
    categories: ["financement"],
    raccourcis: ["marche", "convention", "projet", "rapports", "tache", "mon_rapport"],
    indicateurs: ["marches", "conventions", "projets", "mes_taches", "mes_taches_faites", "reunions"],
    cartes: ["marches", "conventions", "projets", "statut_projets", "mes_taches", "reunions", "a_signer", "mes_rapports", "besoins", "mes_demandes"],
  },
  communication: {
    titre: "Communication",
    categories: ["communication"],
    raccourcis: ["message", "tache", "mon_rapport", "besoin", "conge"],
    indicateurs: ["campagnes", "mes_taches", "mes_taches_faites", "reunions", "besoins", "mon_solde_conges"],
    cartes: ["campagnes", "projets", "mes_taches", "reunions", "besoins", "mes_demandes", "a_signer"],
  },
  juridique: {
    titre: "Marchés et conventions",
    categories: ["juridique"],
    raccourcis: ["marche", "convention", "tache", "mon_rapport", "conge"],
    indicateurs: ["marches", "conventions", "mes_taches", "mes_taches_faites", "reunions", "mon_solde_conges"],
    cartes: ["marches", "conventions", "a_signer", "mes_taches", "reunions", "mes_demandes", "besoins"],
  },
  organisation: {
    titre: "Organisation",
    categories: ["gerant_adjoint"],
    raccourcis: ["projet", "courrier", "visiteur", "rapports_equipe", "mission", "registre"],
    indicateurs: ["presents", "retards", "projets", "courrier", "visiteurs", "rapports"],
    cartes: ["equipe_jour", "taches_equipe", "rapports", "projets", "suivi_chantiers", "courrier", "visites", "absences", "missions", "affaires", "relances"],
  },
  collaborateur: {
    titre: "Mon activité",
    categories: [],
    raccourcis: ["tache", "mon_rapport", "conge", "permission", "bon", "besoin"],
    indicateurs: ["mes_taches", "mes_taches_faites", "mon_solde_conges", "mes_bons", "besoins", "reunions"],
    cartes: ["mes_taches", "mes_rapports", "ma_presence", "missions", "mes_demandes", "reunions", "mes_bons", "besoins", "a_signer", "anniversaires"],
  },
} as const satisfies Record<string, Profil>;

export type CleProfil = keyof typeof PROFILS;

/** Le profil d'une catégorie de rôle ; « Mon activité » pour un rôle sans métier reconnu. */
export function profilDe(categorie: string | null): CleProfil {
  if (!categorie) return "collaborateur";
  const trouve = (Object.keys(PROFILS) as CleProfil[]).find((cle) => (PROFILS[cle].categories as readonly string[]).includes(categorie));
  return trouve ?? "collaborateur";
}

export const INDICATEURS_MAX = 6;
/** Deux rangées pour un profil qui prévoit plus de six chiffres (direction, commercial). */
export const INDICATEURS_MAX_LARGE = 12;
export const CARTES_MAX = 12;

export interface Acces {
  droits: ReadonlySet<Droit>;
  moduleOuvert: (cle: string) => boolean;
  masquees: readonly string[];
  /** Le compte a des collaborateurs sous lui dans l'organigramme. */
  dirige?: boolean;
}

/** Vrai si le compte peut lire l'écran d'où viennent ces chiffres. */
export function blocPermis(bloc: DefinitionBloc, a: Acces): boolean {
  return bloc.droits.some((d) => (a.droits.has(d) || (bloc.equipe && a.dirige)) && a.moduleOuvert(definitionDroit(d).moduleKey)) && !cheminMasque(bloc.href, a.masquees);
}

function choisir<C extends string>(voulus: readonly C[], catalogue: Record<C, DefinitionBloc>, a: Acces, max: number): C[] {
  const suite = [...voulus, ...(Object.keys(catalogue) as C[]).filter((c) => !voulus.includes(c))];
  return suite.filter((c) => blocPermis(catalogue[c], a)).slice(0, max);
}

export interface TableauCompose {
  profil: CleProfil;
  titre: string;
  raccourcis: Raccourci[];
  indicateurs: CleIndicateur[];
  cartes: CleCarte[];
}

/** Le tableau de bord d'un compte : son métier donne l'ordre, ses droits donnent le contenu. */
export function composer(categorie: string | null, a: Acces): TableauCompose {
  const cle = profilDe(categorie);
  const profil: Profil = PROFILS[cle];
  return {
    profil: cle,
    titre: profil.titre,
    raccourcis: profil.raccourcis.map((r): Raccourci => RACCOURCIS[r]).filter((r) => blocPermis({ href: r.href, droits: [r.droit] }, a)),
    indicateurs: choisir(profil.indicateurs, INDICATEURS, a, profil.indicateurs.length > INDICATEURS_MAX ? INDICATEURS_MAX_LARGE : INDICATEURS_MAX),
    cartes: choisir(profil.cartes, CARTES, a, CARTES_MAX),
  };
}

/** Rien à montrer à ce compte : ni chiffre, ni carte, ni raccourci. La connexion mène alors à l'accueil. */
export function tableauVide(t: TableauCompose): boolean {
  return t.indicateurs.length === 0 && t.cartes.length === 0 && t.raccourcis.length === 0;
}

/**
 * Largeurs réelles sur six colonnes : la dernière carte d'une rangée
 * s'étire, pour qu'aucun trou ne reste quand un droit retire une carte.
 */
export function largeurs(cartes: readonly CleCarte[]): number[] {
  const tailles: number[] = cartes.map((c) => CARTES[c].taille);
  let reste = 6;
  for (let i = 0; i < tailles.length; i++) {
    if (tailles[i] > reste) {
      tailles[i - 1] += reste;
      reste = 6;
    }
    reste -= tailles[i];
    if (reste === 0) reste = 6;
  }
  if (tailles.length > 0 && reste < 6) tailles[tailles.length - 1] += reste;
  return tailles;
}

/** Part entière en pour cent, bornée à zéro ; nulle sans base. */
export function part(valeur: number, total: number): number | null {
  return total > 0 ? Math.max(0, Math.round((valeur * 100) / total)) : null;
}

/**
 * Le chiffre repris sur chaque module dans « Mes modules » : celui de son
 * écran, sous réserve du même droit. Un module sans chiffre montre sa
 * description.
 */
export const CHIFFRE_DU_MODULE: Readonly<Record<string, CleIndicateur>> = {
  "/comptabilite": "tresorerie",
  "/tresorerie": "bons_a_traiter",
  "/tresorerie/caisse": "mes_bons",
  "/paie": "masse_salariale",
  "/budgets": "budget",
  "/commercial": "impayes",
  "/commercial/affaires": "pipeline",
  "/commercial/activite": "visites_semaine",
  "/commercial/factures": "devis_relance",
  "/achats": "livraisons",
  "/stock": "stock_seuil",
  "/projets": "projets",
  "/projets/suivi": "fiches_chantier",
  "/projets/journal": "securite_chantier",
  "/missions": "missions",
  "/parc-auto": "vehicules",
  "/parc-informatique": "equipements",
  "/actifs": "echeances_parc",
  "/moyens-generaux": "fournitures",
  "/rh": "effectif",
  "/presences": "mon_solde_conges",
  "/taches": "mes_taches",
  "/meeting": "reunions",
  "/besoins": "besoins",
  "/magasin": "magasin_a_accepter",
  "/communication": "campagnes",
  "/courrier": "courrier",
  "/visiteurs": "visiteurs",
  "/marches": "marches",
};
