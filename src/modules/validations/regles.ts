import type { Droit } from "@/lib/droits/catalogue";

/**
 * Le module Validations : tout ce qui attend une décision, réuni sur un seul
 * écran, et le compte de ce qui a été décidé ce mois-ci.
 *
 * Il n'a pas de table à lui. Chaque catégorie lit la table de son module et
 * renvoie vers l'écran où la décision se prend : approuver un bon de caisse
 * reste l'affaire de la trésorerie, avec ses contrôles (solde, budget,
 * journal). Ici, on voit ; là-bas, on décide.
 *
 * Une catégorie ne s'affiche qu'à qui détient le droit de décider : un
 * commercial n'a pas à savoir combien de congés attendent la direction.
 */

export interface CategorieValidation {
  cle: string;
  titre: string;
  /** Une phrase : ce que la décision déclenche. */
  description: string;
  /** Écran où la décision se prend. */
  href: string;
  /** Droit de décider ; sans lui, la catégorie ne s'affiche pas. */
  droit: Droit;
  /** Table du module, nommée par le code et jamais par la saisie. */
  table: string;
  attente: readonly string[];
  validees: readonly string[];
  rejetees: readonly string[];
  /** Expression SQL du libellé d'une demande, écrite ici et jamais composée de saisie. */
  libelle: string;
  /** Expression SQL du montant (entier, en francs), ou rien quand la demande n'en porte pas. */
  montant: string | null;
  /** Expression SQL du numéro affiché. */
  numero: string;
}

export const CATEGORIES_VALIDATION: readonly CategorieValidation[] = [
  {
    cle: "bons-caisse",
    titre: "Bons de caisse à approuver",
    description: "L'argent ne sort de la caisse qu'après approbation.",
    href: "/tresorerie/caisse",
    droit: "tresorerie.bon.approuver",
    table: "bons_caisse",
    attente: ["demande"],
    validees: ["approuve", "decaisse"],
    rejetees: ["rejete"],
    libelle: "beneficiaire || ' · ' || motif",
    montant: "montant",
    numero: "numero",
  },
  {
    cle: "commandes-internes",
    titre: "Commandes internes à approuver",
    description: "Le besoin d'un service n'est acheté qu'une fois approuvé.",
    href: "/tresorerie/caisse/commandes",
    droit: "tresorerie.bon.approuver",
    table: "bons_commande_interne",
    attente: ["demande"],
    validees: ["approuve"],
    rejetees: ["rejete"],
    libelle: "objet",
    montant: "total",
    numero: "numero",
  },
  {
    cle: "budgets-direction",
    titre: "Budgets à valider par la direction",
    description: "La comptabilité les examine ensuite.",
    href: "/budgets",
    droit: "budgets.direction.valider",
    table: "budgets_departement",
    attente: ["soumis"],
    validees: ["valide_direction", "valide"],
    rejetees: ["rejete"],
    libelle: "departement || ' · ' || exercice",
    montant: "total",
    numero: "numero",
  },
  {
    cle: "budgets-comptabilite",
    titre: "Budgets à valider par la comptabilité",
    description: "Déjà validés par la direction : la dernière étape.",
    href: "/budgets",
    droit: "budgets.comptabilite.valider",
    table: "budgets_departement",
    attente: ["valide_direction"],
    validees: ["valide"],
    rejetees: ["rejete"],
    libelle: "departement || ' · ' || exercice",
    montant: "total",
    numero: "numero",
  },
  {
    cle: "courriers-verifier",
    titre: "Courriers à vérifier",
    description: "Déclaré conforme, le courrier passe à la validation définitive.",
    href: "/courriers/examen",
    droit: "courrier.verifier",
    table: "courriers",
    attente: ["a_verifier"],
    validees: ["a_valider", "valide"],
    rejetees: [],
    libelle: "case when confidentiel then 'Confidentiel' else objet end",
    montant: null,
    numero: "numero",
  },
  {
    cle: "courriers-valider",
    titre: "Courriers à valider",
    description: "Un courrier ne s'imprime et ne s'envoie qu'une fois validé.",
    href: "/courriers/examen",
    droit: "courrier.valider",
    table: "courriers",
    attente: ["a_valider"],
    validees: ["valide"],
    rejetees: [],
    libelle: "case when confidentiel then 'Confidentiel' else objet end",
    montant: null,
    numero: "numero",
  },
  {
    cle: "ordres-mission-revision",
    titre: "Ordres de mission à réviser",
    description: "La direction les valide ensuite.",
    href: "/ordres-mission?statut=soumis",
    droit: "missions.ordre.reviser",
    table: "ordres_mission",
    attente: ["soumis"],
    validees: ["revise", "valide", "regle"],
    rejetees: ["a_corriger", "rejete"],
    libelle: "destination || ' · ' || objet",
    montant: "total",
    numero: "numero",
  },
  {
    cle: "ordres-mission-validation",
    titre: "Ordres de mission à valider",
    description: "Validé, l'ordre part à la comptabilité.",
    href: "/ordres-mission?statut=revise",
    droit: "missions.ordre.valider",
    table: "ordres_mission",
    attente: ["revise"],
    validees: ["valide", "regle"],
    rejetees: ["a_corriger", "rejete"],
    libelle: "destination || ' · ' || objet",
    montant: "total",
    numero: "numero",
  },
  {
    cle: "ordres-mission-paiement",
    titre: "Ordres de mission à mettre en paiement",
    description: "Déjà validés par la direction : les perdiem et le bon de caisse s'ouvrent d'ici.",
    href: "/ordres-mission?statut=valide",
    droit: "missions.ordre.regler",
    table: "ordres_mission",
    attente: ["valide"],
    validees: ["regle"],
    rejetees: [],
    libelle: "destination || ' · ' || objet",
    montant: "total",
    numero: "numero",
  },
  {
    cle: "notes-service",
    titre: "Notes de service à valider",
    description: "Publiée, la note déclare le jour férié et prévient tout le personnel.",
    href: "/presences/notes",
    droit: "budgets.direction.valider",
    table: "notes_service",
    attente: ["a_valider"],
    validees: ["publiee"],
    rejetees: [],
    libelle: "objet",
    montant: null,
    numero: "coalesce(numero, 'Note de service')",
  },
  {
    cle: "plannings-departement",
    titre: "Plannings de département à valider",
    description: "Validé, le planning s'inscrit au planning commun.",
    href: "/planning/departements",
    droit: "planning.departement.valider",
    table: "plannings_departement",
    attente: ["propose"],
    validees: ["valide"],
    rejetees: ["a_corriger"],
    libelle: "departement || ' · ' || titre",
    montant: null,
    numero: "numero",
  },
  {
    cle: "depenses-projet",
    titre: "Dépenses de projet à approuver",
    description: "Une dépense engage le budget du projet dès son approbation.",
    href: "/projets/depenses",
    droit: "depense.approuver",
    table: "depenses",
    attente: ["demandee"],
    validees: ["approuvee", "payee"],
    rejetees: ["rejetee"],
    libelle: "objet",
    montant: "montant",
    numero: "numero",
  },
  {
    cle: "bons-magasin",
    titre: "Bons de magasin à accepter",
    description: "Le stock du chantier ne bouge qu'une fois le bon accepté.",
    href: "/magasin/bons?statut=a_accepter",
    droit: "magasin.superviser",
    table: "bons_magasin",
    attente: ["a_accepter"],
    validees: ["accepte"],
    rejetees: ["refuse"],
    libelle: "case when sens = 'entree' then 'Entrée' else 'Sortie' end || coalesce(' · ' || tiers_nom, '')",
    montant: null,
    numero: "numero",
  },
  {
    cle: "conges",
    titre: "Demandes de congé",
    description: "Le collaborateur attend la réponse pour s'organiser.",
    href: "/presences/conges",
    droit: "conges.valider",
    table: "conges",
    attente: ["demande"],
    validees: ["approuve"],
    rejetees: ["refuse"],
    libelle: "coalesce(motif, 'Congé')",
    montant: null,
    numero: "numero",
  },
  {
    cle: "permissions",
    titre: "Demandes de permission",
    description: "Absences de quelques heures ou de quelques jours.",
    href: "/presences/permissions",
    droit: "conges.valider",
    table: "demandes_permission",
    attente: ["demande"],
    validees: ["approuve"],
    rejetees: ["refuse"],
    libelle: "coalesce(motif, 'Permission')",
    montant: null,
    numero: "numero",
  },
  {
    cle: "commandes-achat",
    titre: "Commandes fournisseurs en brouillon",
    description: "La commande part au fournisseur une fois envoyée.",
    href: "/achats/commandes",
    droit: "achats.commande.gerer",
    table: "commandes_achat",
    attente: ["brouillon"],
    validees: ["envoyee", "partielle", "recue"],
    rejetees: ["annulee"],
    libelle: "fournisseur_nom",
    montant: "total_ttc",
    numero: "numero",
  },
  {
    cle: "pieces-commerciales",
    titre: "Devis et factures en brouillon",
    description: "À vérifier puis émettre depuis la pièce.",
    href: "/commercial/factures",
    droit: "commercial.piece.gerer",
    table: "pieces_commerciales",
    attente: ["brouillon"],
    validees: ["emise", "acceptee", "convertie"],
    rejetees: ["refusee", "annulee"],
    libelle: "coalesce(client_nom, 'Sans client')",
    montant: "total_ttc",
    numero: "numero",
  },
  {
    cle: "paie",
    titre: "Paie à valider",
    description: "Les bulletins ne se paient qu'une fois la période validée.",
    href: "/paie",
    droit: "personnes.paie.valider",
    table: "periodes_paie",
    attente: ["preparation"],
    validees: ["validee"],
    rejetees: [],
    libelle: "'Paie de ' || mois",
    montant: "total_net",
    numero: "mois",
  },
];

/** Les catégories que cette session peut décider, dans l'ordre de l'écran. */
export function categoriesVisibles(
  droits: Iterable<Droit>,
  ouverte: (droit: Droit) => boolean = () => true,
): CategorieValidation[] {
  const accordes = new Set(droits);
  // La vérification des courriers attend l'assistant(e), pas qui les valide ensuite.
  return CATEGORIES_VALIDATION.filter((c) => accordes.has(c.droit) && ouverte(c.droit) && !(c.cle === "courriers-verifier" && accordes.has("courrier.valider")));
}

export interface CompteCategorie {
  cle: string;
  enAttente: number;
  valideesDuMois: number;
  rejeteesDuMois: number;
}

export interface Recapitulatif {
  enAttente: number;
  valideesDuMois: number;
  rejeteesDuMois: number;
  /** Part des décisions du mois qui sont des validations, en pour cent entier ; nulle sans décision. */
  tauxValidation: number | null;
  /** Catégories qui attendent au moins une décision. */
  categoriesEnAttente: number;
}

export function recapituler(comptes: readonly CompteCategorie[]): Recapitulatif {
  let enAttente = 0;
  let valideesDuMois = 0;
  let rejeteesDuMois = 0;
  let categoriesEnAttente = 0;
  for (const c of comptes) {
    enAttente += c.enAttente;
    valideesDuMois += c.valideesDuMois;
    rejeteesDuMois += c.rejeteesDuMois;
    if (c.enAttente > 0) categoriesEnAttente += 1;
  }
  const decisions = valideesDuMois + rejeteesDuMois;
  return {
    enAttente,
    valideesDuMois,
    rejeteesDuMois,
    tauxValidation: decisions === 0 ? null : Math.round((valideesDuMois * 100) / decisions),
    categoriesEnAttente,
  };
}

/**
 * Les catégories dans l'ordre d'affichage : celles qui attendent d'abord,
 * les plus chargées en tête ; à égalité, l'ordre du catalogue.
 */
export function ordonner<T extends { cle: string; enAttente: number }>(liste: readonly T[]): T[] {
  const rang = new Map(CATEGORIES_VALIDATION.map((c, i) => [c.cle, i]));
  return [...liste].sort((a, b) => b.enAttente - a.enAttente || (rang.get(a.cle) ?? 0) - (rang.get(b.cle) ?? 0));
}
