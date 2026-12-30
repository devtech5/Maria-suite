/**
 * Activité commerciale BTP : les règles, sans base ni React.
 *
 * Née de la « Feuille de route et plan d'action commercial » de la direction
 * (29 décembre 2026) : repérer les chantiers en amont, voir les prescripteurs,
 * tenir des objectifs chaque semaine, rendre compte à la Gérance le vendredi
 * avant 16 h 30, intégrer un nouveau commercial en 90 jours, passer l'affaire
 * gagnée aux équipes travaux.
 *
 * La relation client, les affaires et les devis restent dans leurs modules
 * (`crm`, `prospection`, `facturation`) : ici, on les COMPTE.
 */

import { ajouterJours, estJour, jourSemaine } from "@/modules/taches/rapports-regles";
import { parametre } from "@/lib/parametres";

const dans = <T extends string>(liste: readonly T[], v: unknown): v is T => typeof v === "string" && (liste as readonly string[]).includes(v);

// ------------------------------------------------------------ veille chantiers

export const SOURCES_REPERAGE = ["permis_construire", "appel_offres", "tournee", "recommandation", "salon", "autre"] as const;
export type SourceReperage = (typeof SOURCES_REPERAGE)[number];
export const LIBELLE_SOURCE: Record<SourceReperage, string> = {
  permis_construire: "Permis de construire",
  appel_offres: "Appel d'offres",
  tournee: "Tournée terrain",
  recommandation: "Recommandation",
  salon: "Salon, forum",
  autre: "Autre",
};
export const estSource = (v: unknown): v is SourceReperage => dans(SOURCES_REPERAGE, v);

export const STADES_CHANTIER = ["etude", "permis_obtenu", "gros_oeuvre", "second_oeuvre", "finitions", "renovation"] as const;
export type StadeChantier = (typeof STADES_CHANTIER)[number];
export const LIBELLE_STADE: Record<StadeChantier, string> = {
  etude: "À l'étude",
  permis_obtenu: "Permis obtenu",
  gros_oeuvre: "Gros œuvre",
  second_oeuvre: "Second œuvre",
  finitions: "Finitions",
  renovation: "Rénovation",
};
export const estStade = (v: unknown): v is StadeChantier => dans(STADES_CHANTIER, v);

export type StatutReperage = "a_qualifier" | "qualifie" | "converti" | "ecarte";
export const LIBELLE_STATUT_REPERAGE: Record<StatutReperage, string> = {
  a_qualifier: "À qualifier",
  qualifie: "Qualifié",
  converti: "Devenu une affaire",
  ecarte: "Écarté",
};
export const reperageOuvert = (s: StatutReperage): boolean => s === "a_qualifier" || s === "qualifie";

/** Échéance proche ou passée d'un appel d'offres encore ouvert. */
export function alerteEcheance(r: { statut: StatutReperage; dateLimite: string | null }, aujourdhui: string): "passee" | "proche" | null {
  if (!r.dateLimite || !reperageOuvert(r.statut)) return null;
  if (r.dateLimite < aujourdhui) return "passee";
  return r.dateLimite <= ajouterJours(aujourdhui, 7) ? "proche" : null;
}

// ---------------------------------------------------------------- objectifs

/** Ce que la Gérance fixe pour une semaine. Tous des nombres entiers. */
export const CLES_OBJECTIF = ["visitesChantier", "rendezVous", "rdvPrescripteurs", "appels", "opportunites", "devis"] as const;
export type CleObjectif = (typeof CLES_OBJECTIF)[number];
export type Objectifs = Record<CleObjectif, number>;

export const LIBELLE_OBJECTIF: Record<CleObjectif, string> = {
  visitesChantier: "Visites de chantier",
  rendezVous: "Rendez-vous face à face",
  rdvPrescripteurs: "Dont prescripteurs",
  appels: "Appels",
  opportunites: "Opportunités détectées",
  devis: "Devis émis",
};

/** Pour une tête de colonne. */
export const LIBELLE_OBJECTIF_COURT: Record<CleObjectif, string> = { visitesChantier: "Visites", rendezVous: "RDV", rdvPrescripteurs: "Prescr.", appels: "Appels", opportunites: "Opport.", devis: "Devis" };

/** Les objectifs de la feuille de route, valables tant que la Gérance n'en a pas fixé d'autres. */
export const OBJECTIFS_DEPART: Objectifs = { visitesChantier: 8, rendezVous: 10, rdvPrescripteurs: 2, appels: 20, opportunites: 2, devis: 3 };
/** Part des devis qui doit aboutir, en pourcentage. */
export const tauxTransformationVise = (): number => parametre("transformationVisee");
/** Une offre se remet en 72 heures au plus. */
export const delaiOffreVise = (): number => parametre("delaiOffreHeures");

export function lireObjectifs(lire: (cle: string) => unknown): Objectifs | null {
  const o = {} as Objectifs;
  for (const cle of CLES_OBJECTIF) {
    const brut = String(lire(cle) ?? "").trim();
    if (!/^\d{1,3}$/.test(brut)) return null;
    o[cle] = Number(brut);
  }
  return o;
}

/** Avancement vers un objectif, en % entier ; nul sans objectif. Peut dépasser 100. */
export const avancement = (fait: number, objectif: number): number | null => (objectif <= 0 ? null : Math.floor((fait * 100) / objectif));

// ------------------------------------------------------------------ semaine

/** 1 lundi … 7 dimanche. */
const jourIso = (jour: string): number => jourSemaine(jour) || 7;

/** Le lundi de la semaine de ce jour. */
export const lundiDe = (jour: string): string => ajouterJours(jour, 1 - jourIso(jour));
export const estLundi = (v: unknown): v is string => estJour(v) && jourSemaine(v) === 1;
/** Semaine commerciale : du lundi au dimanche, pour ne pas perdre un samedi de tournée. */
export const finSemaine = (lundi: string): string => ajouterJours(lundi, 6);
export const vendrediDe = (lundi: string): string => ajouterJours(lundi, 4);

/** Heure limite du rapport à la Gérance, le vendredi, en minutes depuis minuit (Entreprise › Règles). */
export const limiteRapport = (): number => parametre("limiteRapportCommercial");

interface Instant {
  jour: string;
  heure: number;
  minute: number;
}

/** Vrai si, à cet instant local, le rapport de la semaine est encore dans les temps. */
export function dansLesTemps(lundi: string, { jour, heure, minute }: Instant): boolean {
  const vendredi = vendrediDe(lundi);
  if (jour !== vendredi) return jour < vendredi;
  return heure * 60 + minute <= limiteRapport();
}

/** Vendredi à partir de 15 h : le commercial qui n'a rien transmis est prévenu, tant qu'il est encore temps. */
export const heureDuRappel = (i: Instant): boolean => jourSemaine(i.jour) === 5 && i.heure * 60 + i.minute >= limiteRapport() - 90 && dansLesTemps(lundiDe(i.jour), i);
/** Une fois l'heure passée, et jusqu'au dimanche : la Gérance sait qui manque. */
export const heureDuRetard = (i: Instant): boolean => jourIso(i.jour) >= 5 && !dansLesTemps(lundiDe(i.jour), i);

// ------------------------------------------------------------------- chiffres

/** L'activité d'un commercial sur une période. Montants en francs entiers. */
export interface Chiffres {
  visitesChantier: number;
  /** Rendez-vous, visites chez le client et démonstrations. */
  rendezVous: number;
  /** Parmi eux, ceux avec un architecte, un bureau d'études ou un économiste. */
  rdvPrescripteurs: number;
  appels: number;
  nouveauxProspects: number;
  /** Chantiers repérés et affaires ouvertes, une affaire née d'un repérage ne comptant qu'une fois. */
  opportunites: number;
  devis: number;
  devisMontantHt: number;
  /** Délai moyen entre l'ouverture de l'affaire et l'envoi de son devis, en heures entières. */
  delaiOffreHeures: number | null;
  affairesGagnees: number;
  montantGagne: number;
  ventesHt: number;
  encaissements: number;
  /** À la fin de la période : affaires en cours et devis à relancer. */
  pipelineAffaires: number;
  pipelineMontant: number;
  devisARelancer: number;
  /** Devis acceptés sur devis émis des 90 jours précédents, en % entier. */
  tauxTransformation: number | null;
}

export const CHIFFRES_VIDES: Chiffres = {
  visitesChantier: 0,
  rendezVous: 0,
  rdvPrescripteurs: 0,
  appels: 0,
  nouveauxProspects: 0,
  opportunites: 0,
  devis: 0,
  devisMontantHt: 0,
  delaiOffreHeures: null,
  affairesGagnees: 0,
  montantGagne: 0,
  ventesHt: 0,
  encaissements: 0,
  pipelineAffaires: 0,
  pipelineMontant: 0,
  devisARelancer: 0,
  tauxTransformation: null,
};

// ------------------------------------------------------------------- rapport

export type StatutRapportCommercial = "brouillon" | "transmis" | "vu";
export const LIBELLE_STATUT_RAPPORT: Record<StatutRapportCommercial, string> = { brouillon: "À transmettre", transmis: "Transmis", vu: "Vu par la Gérance" };

// --------------------------------------------------------------- intégration

export type PhaseIntegration = "immersion" | "deploiement" | "acceleration";
export const PHASES_INTEGRATION: readonly { cle: PhaseIntegration; libelle: string; du: number; au: number }[] = [
  { cle: "immersion", libelle: "Immersion", du: 1, au: 30 },
  { cle: "deploiement", libelle: "Déploiement", du: 31, au: 60 },
  { cle: "acceleration", libelle: "Accélération", du: 61, au: 90 },
];

export interface EtapeIntegration {
  phase: PhaseIntegration;
  /** Une action à mener, ou un livrable attendu à la fin de la phase. */
  type: "action" | "livrable";
  libelle: string;
  /** Jour où l'étape a été cochée, et par qui. */
  faitLe: string | null;
  faitPar: string | null;
}

const etapes = (phase: PhaseIntegration, actions: string[], livrables: string[]): EtapeIntegration[] => [
  ...actions.map((libelle): EtapeIntegration => ({ phase, type: "action", libelle, faitLe: null, faitPar: null })),
  ...livrables.map((libelle): EtapeIntegration => ({ phase, type: "livrable", libelle, faitLe: null, faitPar: null })),
];

/** La feuille de route de la direction, recopiée au départ de chaque parcours. */
export const FEUILLE_DE_ROUTE: readonly EtapeIntegration[] = [
  ...etapes(
    "immersion",
    ["Formation aux produits, tarifs et processus internes", "Audit du fichier clients existant et de la concurrence", "Premières tournées en binôme sur chantiers et agences"],
    ["Cartographie complète du secteur attribué", "Liste qualifiée de 50 prospects prioritaires", "Maîtrise du discours technique et des outils de suivi client"],
  ),
  ...etapes(
    "deploiement",
    ["Lancement de la prospection autonome (terrain et téléphone)", "Prise de rendez-vous avec les prescripteurs (architectes, bureaux d'études)", "Rédaction et soutenance des premiers devis"],
    ["12 à 15 rendez-vous qualifiés par semaine", "100 % des devis relancés sous 5 jours ouvrés", "Premières signatures et ouvertures de comptes"],
  ),
  ...etapes(
    "acceleration",
    ["Optimisation du taux de conversion et défense des marges", "Suivi des chantiers livrés et ventes additionnelles", "Réajustement de la stratégie sectorielle avec la direction"],
    ["80 à 100 % de l'objectif mensuel de chiffre d'affaires atteint", "Plus de 25 % des devis transformés", "Pipeline prévisionnel consolidé à 3 mois"],
  ),
];

/** Jour du parcours : 1 le premier jour ; au-delà de 90, le parcours est échu. */
export function jourDuParcours(debut: string, aujourdhui: string): number {
  return Math.round((Date.parse(`${aujourdhui}T00:00:00Z`) - Date.parse(`${debut}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Une étape est en retard quand sa phase est finie et qu'elle n'est pas cochée. */
export function etapeEnRetard(e: EtapeIntegration, jour: number): boolean {
  const phase = PHASES_INTEGRATION.find((p) => p.cle === e.phase);
  return e.faitLe === null && phase !== undefined && jour > phase.au;
}

// ----------------------------------------------------------------- passation

export type StatutPassation = "transmise" | "acceptee" | "renvoyee";
export const LIBELLE_STATUT_PASSATION: Record<StatutPassation, string> = { transmise: "À accepter par les travaux", acceptee: "Acceptée", renvoyee: "À compléter" };

/** Ce que l'équipe travaux doit trouver au dossier pour démarrer sans rappeler le commercial. */
export const PIECES_PASSATION = [
  "Devis ou marché signé",
  "Cahier des charges (CCTP, DPGF)",
  "Plans et relevés techniques",
  "Planning promis au client",
  "Acompte encaissé",
] as const;

export interface PiecePassation {
  libelle: string;
  fournie: boolean;
}

export const piecesManquantes = (pieces: readonly PiecePassation[]): string[] => pieces.filter((p) => !p.fournie).map((p) => p.libelle);
