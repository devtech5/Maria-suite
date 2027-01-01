/**
 * Programme de travail du service comptable, repris du programme 2027 de la
 * direction, et calcul des échéances récurrentes. Sans base : se teste seul.
 */
import { parametre } from "@/lib/parametres";

const JOUR_MS = 86_400_000;
const enDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const enIso = (d: Date) => d.toISOString().slice(0, 10);
export const decaler = (iso: string, jours: number): string => enIso(new Date(enDate(iso).getTime() + jours * JOUR_MS));
export const ecartJours = (de: string, a: string): number => Math.round((enDate(a).getTime() - enDate(de).getTime()) / JOUR_MS);

// ------------------------------------------------------------- semaine

export interface TacheProgramme {
  cle: string;
  libelle: string;
  liens: readonly { href: string; libelle: string }[];
}

export interface JourProgramme extends TacheProgramme {
  /** 1 lundi … 5 vendredi. */
  rang: number;
  jour: string;
}

export const TACHE_QUOTIDIENNE: TacheProgramme = {
  cle: "quotidien",
  libelle: "Enregistrer les recettes, les dépenses et leurs pièces",
  liens: [
    { href: "/tresorerie/mouvements", libelle: "Mouvements" },
    { href: "/tresorerie/caisse", libelle: "Bons de caisse" },
  ],
};

export const SEMAINE_COMPTABLE: readonly JourProgramme[] = [
  {
    cle: "lundi",
    rang: 1,
    jour: "Lundi",
    libelle: "Besoins financiers des chantiers",
    liens: [
      { href: "/comptabilite/chantiers", libelle: "Chantiers" },
      { href: "/tresorerie/previsions", libelle: "Prévisions" },
    ],
  },
  {
    cle: "mardi",
    rang: 2,
    jour: "Mardi",
    libelle: "Achats et factures fournisseurs",
    liens: [
      { href: "/achats/factures", libelle: "Factures" },
      { href: "/comptabilite/chantiers/imputer", libelle: "Imputer aux chantiers" },
    ],
  },
  {
    cle: "mercredi",
    rang: 3,
    jour: "Mercredi",
    libelle: "Encaissements et créances clients",
    liens: [
      { href: "/commercial/factures", libelle: "Factures" },
      { href: "/rapports/creances-anciennete", libelle: "Créances" },
    ],
  },
  { cle: "jeudi", rang: 4, jour: "Jeudi", libelle: "Salaires, avances et dépenses de personnel", liens: [{ href: "/paie", libelle: "Paie" }] },
  {
    cle: "vendredi",
    rang: 5,
    jour: "Vendredi",
    libelle: "Caisse, banque et mouvements de la semaine",
    liens: [
      { href: "/tresorerie", libelle: "Comptes" },
      { href: "/tresorerie/rapprochement", libelle: "Rapprochement" },
    ],
  },
];

export const TACHE_MENSUELLE: TacheProgramme = {
  cle: "fin-mois",
  libelle: "Rapprochements, contrôles et dossier de la direction",
  liens: [
    { href: "/tresorerie/rapprochement", libelle: "Rapprochement" },
    { href: "/comptabilite/dossiers", libelle: "Dossier mensuel" },
  ],
};

export const PRIORITES_TRIMESTRE: readonly string[] = [
  "Structuration : plan des chantiers, budgets et pièces en ordre",
  "Contrôle des coûts et rentabilité des chantiers",
  "Trésorerie et contrôle interne",
  "Préparation de la clôture et du budget suivant",
];
export const trimestreDe = (iso: string): number => Math.floor((Number(iso.slice(5, 7)) - 1) / 3) + 1;

export function lundiDe(iso: string): string {
  const jour = enDate(iso).getUTCDay();
  return decaler(iso, jour === 0 ? -6 : 1 - jour);
}

export const TACHES: readonly TacheProgramme[] = [TACHE_QUOTIDIENNE, ...SEMAINE_COMPTABLE, TACHE_MENSUELLE];

/** Période à laquelle une tâche se coche : le jour, la semaine (son lundi) ou le mois. */
export function periodeDeTache(cle: string, jour: string): string | null {
  if (cle === TACHE_QUOTIDIENNE.cle) return jour;
  if (cle === TACHE_MENSUELLE.cle) return jour.slice(0, 7);
  return SEMAINE_COMPTABLE.some((t) => t.cle === cle) ? lundiDe(jour) : null;
}

// ----------------------------------------------------------- échéances

export type Periodicite = "unique" | "mensuelle" | "trimestrielle" | "annuelle";
export const PERIODICITES: Record<Periodicite, { libelle: string; mois: number }> = {
  mensuelle: { libelle: "Chaque mois", mois: 1 },
  trimestrielle: { libelle: "Chaque trimestre", mois: 3 },
  annuelle: { libelle: "Chaque année", mois: 12 },
  unique: { libelle: "Une seule fois", mois: 0 },
};
export const periodiciteConnue = (p: string): p is Periodicite => Object.hasOwn(PERIODICITES, p);

/**
 * L'échéance qui suit. `jourDuMois` garde le jour voulu : le 31 passe au 28
 * en février, puis revient au 31 en mars. Nul pour une échéance unique.
 */
export function echeanceSuivante(echeance: string, periodicite: Periodicite, jourDuMois: number): string | null {
  const pas = PERIODICITES[periodicite].mois;
  if (pas === 0) return null;
  const [a, m] = echeance.split("-").map(Number);
  const dernier = new Date(Date.UTC(a, m - 1 + pas + 1, 0));
  return enIso(new Date(Date.UTC(dernier.getUTCFullYear(), dernier.getUTCMonth(), Math.min(jourDuMois, dernier.getUTCDate()))));
}

/** Jours avant l'échéance où la cloche prévient. */
export const preavisJours = (): number => parametre("preavisFiscalJours");
/** Au-delà, un retard ne se rappelle plus : il reste écrit en rouge à l'écran. */
export const retardRappeleJours = (): number => parametre("retardFiscalJours");

export type EtatEcheance = "retard" | "proche" | "a_venir";
export function etatEcheance(echeance: string, aujourdhui: string): EtatEcheance {
  const reste = ecartJours(aujourdhui, echeance);
  return reste < 0 ? "retard" : reste <= preavisJours() ? "proche" : "a_venir";
}

/** Le rappel dû aujourd'hui pour une échéance, ou nul. */
export function rappelDu(echeance: string, aujourdhui: string): "avant" | "retard" | null {
  const etat = etatEcheance(echeance, aujourdhui);
  if (etat === "proche") return "avant";
  return etat === "retard" && ecartJours(echeance, aujourdhui) <= retardRappeleJours() ? "retard" : null;
}

export function delaiEnMots(echeance: string, aujourdhui: string): string {
  const reste = ecartJours(aujourdhui, echeance);
  if (reste === 0) return "Aujourd'hui";
  const n = Math.abs(reste);
  const jours = `${n} jour${n > 1 ? "s" : ""}`;
  return reste > 0 ? `Dans ${jours}` : `En retard de ${jours}`;
}

export interface ModeleObligation {
  libelle: string;
  organisme: string;
  periodicite: Periodicite;
  /** Jour et mois usuels, `MM-JJ` ; nul quand la date est à demander au comptable. */
  jour: string | null;
  notes: string;
}

/**
 * Obligations que l'application ne calcule pas, proposées à l'ajout. Les dates
 * sont des usages à confirmer avec le comptable ou le centre des impôts.
 */
export const MODELES_OBLIGATION: readonly ModeleObligation[] = [
  { libelle: "Régularisation annuelle de l'impôt sur salaires", organisme: "DGI", periodicite: "annuelle", jour: "02-15", notes: "15 février pour les entreprises suivies par un centre des impôts." },
  { libelle: "Déclaration de résultat et états financiers", organisme: "DGI", periodicite: "annuelle", jour: "05-30", notes: "30 mai ; 30 juin quand un commissaire aux comptes est obligatoire." },
  { libelle: "Déclaration annuelle des salaires (DISA)", organisme: "CNPS", periodicite: "annuelle", jour: "03-31", notes: "31 mars, à confirmer auprès de la CNPS." },
  { libelle: "Patente", organisme: "DGI", periodicite: "annuelle", jour: "03-15", notes: "Déclaration et première moitié le 15 mars, seconde moitié le 15 juillet. À confirmer auprès du centre des impôts." },
  { libelle: "Impôt foncier", organisme: "DGI", periodicite: "annuelle", jour: "01-15", notes: "Déclaration des immeubles le 15 janvier. À confirmer auprès du centre des impôts." },
];

/** La prochaine date d'un jour et mois usuels. */
export function prochaineDate(jour: string, aujourdhui: string): string {
  const cette = `${aujourdhui.slice(0, 4)}-${jour}`;
  return cette >= aujourdhui ? cette : `${Number(aujourdhui.slice(0, 4)) + 1}-${jour}`;
}
