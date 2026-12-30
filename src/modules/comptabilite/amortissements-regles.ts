import type { Ecriture } from "@/lib/comptabilite/ecritures";
import { divideMoney } from "@/lib/money";
import type { TypeActif } from "@/modules/actifs/schema";

/**
 * Amortissement linéaire des immobilisations, au prorata du temps (année de
 * 360 jours, douze mois de 30).
 *
 * La dotation d'un exercice est la différence entre deux cumuls arrondis, pas
 * un arrondi de l'annuité : la somme des dotations retombe donc toujours
 * exactement sur la base, sans franc perdu la dernière année.
 *
 * Ce fichier ne dépend pas de la base : il se teste seul.
 */

export type CategorieImmobilisation = "transport" | "informatique" | "bureau" | "mobilier" | "materiel" | "batiment" | "logiciel";

export interface DefinitionCategorie {
  libelle: string;
  /** Compte de l'immobilisation, et celui de son amortissement. */
  compte: string;
  compteAmortissement: string;
  /** 6812 pour l'incorporel, 6813 pour le corporel. */
  compteDotation: "6812" | "6813";
  /** Durée proposée, en mois. Usage ivoirien courant ; le comptable la confirme ou la change. */
  dureeMois: number;
}

export const CATEGORIES_IMMOBILISATION: Record<CategorieImmobilisation, DefinitionCategorie> = {
  transport: { libelle: "Matériel de transport", compte: "245", compteAmortissement: "2845", compteDotation: "6813", dureeMois: 36 },
  materiel: { libelle: "Engins et matériel de chantier", compte: "241", compteAmortissement: "2841", compteDotation: "6813", dureeMois: 60 },
  informatique: { libelle: "Matériel informatique", compte: "2442", compteAmortissement: "28442", compteDotation: "6813", dureeMois: 36 },
  bureau: { libelle: "Matériel de bureau", compte: "2441", compteAmortissement: "28441", compteDotation: "6813", dureeMois: 60 },
  mobilier: { libelle: "Mobilier de bureau", compte: "2444", compteAmortissement: "28444", compteDotation: "6813", dureeMois: 120 },
  batiment: { libelle: "Bâtiments", compte: "231", compteAmortissement: "2831", compteDotation: "6813", dureeMois: 240 },
  logiciel: { libelle: "Logiciels", compte: "213", compteAmortissement: "2813", compteDotation: "6812", dureeMois: 36 },
};
export const ORDRE_CATEGORIES = Object.keys(CATEGORIES_IMMOBILISATION) as CategorieImmobilisation[];
export const categorieImmobilisationConnue = (c: string): c is CategorieImmobilisation => Object.hasOwn(CATEGORIES_IMMOBILISATION, c);

const PAR_TYPE: Record<TypeActif, CategorieImmobilisation> = { vehicule: "transport", informatique: "informatique", engin: "materiel", mobilier: "mobilier", local: "batiment" };
export const categorieDuType = (type: TypeActif): CategorieImmobilisation => PAR_TYPE[type];

export interface PlanAmortissement {
  valeur: number;
  /** Valeur qu'on compte en tirer à la fin : elle ne s'amortit pas. */
  valeurResiduelle: number;
  miseEnService: string;
  dureeMois: number;
  /**
   * Reprise d'une immobilisation déjà amortie ailleurs : premier exercice tenu
   * ici, et amortissements pratiqués avant lui. Nul pour un bien neuf.
   */
  repriseExercice: string | null;
  cumulAnterieur: number;
  /** Cession ou mise au rebut : plus d'amortissement après ce jour. */
  sortieLe: string | null;
}

/** Rang d'une date dans un calendrier de mois de 30 jours. Le 31 vaut le 30. */
function rang(iso: string): number {
  const [a, m, j] = iso.split("-").map(Number);
  return a * 360 + (m - 1) * 30 + Math.min(j, 30) - 1;
}
const debutExercice = (exercice: string) => Number(exercice) * 360;

/** Amortissements cumulés au 31 décembre de l'exercice. */
export function cumulAu(p: PlanAmortissement, exercice: string): number {
  const base = p.valeur - p.valeurResiduelle;
  const fin = debutExercice(exercice) + 360;
  // Le jour de sortie compte encore.
  const arret = p.sortieLe ? Math.min(fin, rang(p.sortieLe) + 1) : fin;
  const depart = rang(p.miseEnService);
  const terme = depart + p.dureeMois * 30;
  if (p.repriseExercice === null) return amorti(base, arret - depart, terme - depart);
  if (exercice < p.repriseExercice) return p.cumulAnterieur;
  const reprise = Math.max(debutExercice(p.repriseExercice), depart);
  return p.cumulAnterieur + amorti(base - p.cumulAnterieur, arret - reprise, terme - reprise);
}

/** Amortissements cumulés au soir d'un jour, jour compris. */
export function cumulAuJour(p: PlanAmortissement, jour: string): number {
  if (jour < p.miseEnService) return 0;
  const arret = p.sortieLe && p.sortieLe < jour ? p.sortieLe : jour;
  return cumulAu({ ...p, sortieLe: arret }, jour.slice(0, 4));
}

/** Dernier jour d'amortissement : la fin de la durée, jour compris. */
export function finAmortissement(p: Pick<PlanAmortissement, "miseEnService" | "dureeMois">): string {
  const dernier = rang(p.miseEnService) + p.dureeMois * 30 - 1;
  const a = Math.floor(dernier / 360);
  const m = Math.floor((dernier % 360) / 30);
  const fin = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  // Le trentième jour est la fin du mois, quel que soit le mois.
  const j = (dernier % 30) + 1;
  return `${a}-${String(m + 1).padStart(2, "0")}-${String(j === 30 ? fin : Math.min(j, fin)).padStart(2, "0")}`;
}

function amorti(base: number, ecoules: number, total: number): number {
  if (ecoules <= 0) return 0;
  if (ecoules >= total) return base;
  return divideMoney(base * ecoules, total);
}

export const dotationDe = (p: PlanAmortissement, exercice: string): number => {
  if (p.repriseExercice !== null && exercice < p.repriseExercice) return 0;
  return cumulAu(p, exercice) - cumulAu(p, String(Number(exercice) - 1));
};

export interface AnnuiteAmortissement {
  exercice: string;
  dotation: number;
  cumul: number;
  valeurNette: number;
}

/** Le tableau d'amortissement, du premier exercice au dernier qui porte une dotation. */
export function tableauAmortissement(p: PlanAmortissement): AnnuiteAmortissement[] {
  const premier = Number(p.repriseExercice ?? p.miseEnService.slice(0, 4));
  const lignes: AnnuiteAmortissement[] = [];
  // Durée plafonnée à 50 ans à la saisie : la boucle est bornée.
  for (let a = premier; a <= premier + 51; a++) {
    const exercice = String(a);
    const dotation = dotationDe(p, exercice);
    if (dotation === 0 && lignes.length > 0) break;
    if (dotation === 0) continue;
    const cumul = cumulAu(p, exercice);
    lignes.push({ exercice, dotation, cumul, valeurNette: p.valeur - cumul });
  }
  return lignes;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Pourquoi le plan ne tient pas ; nul s'il est bon. */
export function refusPlan(p: PlanAmortissement): string | null {
  if (!Number.isSafeInteger(p.valeur) || p.valeur <= 0) return "Indiquez la valeur d'acquisition.";
  if (!Number.isSafeInteger(p.valeurResiduelle) || p.valeurResiduelle < 0 || p.valeurResiduelle >= p.valeur) return "La valeur résiduelle doit rester sous la valeur d'acquisition.";
  if (!DATE.test(p.miseEnService)) return "Indiquez la date de mise en service.";
  if (!Number.isInteger(p.dureeMois) || p.dureeMois < 12 || p.dureeMois > 600) return "La durée va d'un an à cinquante ans.";
  if (p.sortieLe !== null && (!DATE.test(p.sortieLe) || p.sortieLe < p.miseEnService)) return "La sortie ne peut pas précéder la mise en service.";
  if (p.repriseExercice === null) return p.cumulAnterieur === 0 ? null : "Des amortissements antérieurs demandent le premier exercice tenu ici.";
  if (!/^\d{4}$/.test(p.repriseExercice) || p.repriseExercice <= p.miseEnService.slice(0, 4)) return "Le premier exercice tenu ici doit suivre l'année de mise en service.";
  if (!Number.isSafeInteger(p.cumulAnterieur) || p.cumulAnterieur < 0 || p.cumulAnterieur > p.valeur - p.valeurResiduelle) return "Les amortissements antérieurs dépassent la valeur à amortir.";
  return null;
}

/** L'écriture de fin d'exercice : une ligne par compte, pas une par bien. */
export function ecritureDotations(p: { exercice: string; piece: string; dotations: readonly { categorie: CategorieImmobilisation; montant: number }[] }): Ecriture {
  const debits = new Map<string, number>();
  const credits = new Map<string, { libelle: string; montant: number }>();
  for (const d of p.dotations) {
    const c = CATEGORIES_IMMOBILISATION[d.categorie];
    debits.set(c.compteDotation, (debits.get(c.compteDotation) ?? 0) + d.montant);
    credits.set(c.compteAmortissement, { libelle: `Amortissements, ${c.libelle.toLowerCase()}`, montant: (credits.get(c.compteAmortissement)?.montant ?? 0) + d.montant });
  }
  return {
    journal: "OD",
    date: `${p.exercice}-12-31`,
    piece: p.piece,
    libelle: `Dotations aux amortissements ${p.exercice}`,
    lignes: [
      ...[...debits].sort().map(([compte, montant]) => ({
        compte,
        libelleCompte: compte === "6812" ? "Dotations aux amortissements, immobilisations incorporelles" : "Dotations aux amortissements, immobilisations corporelles",
        debit: montant,
        credit: 0,
      })),
      ...[...credits].sort(([a], [b]) => a.localeCompare(b)).map(([compte, c]) => ({ compte, libelleCompte: c.libelle, debit: 0, credit: c.montant })),
    ],
  };
}
