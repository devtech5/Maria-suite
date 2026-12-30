/**
 * Situations de travaux : règles pures, sans base.
 *
 * Une situation déclare le CUMUL des travaux exécutés à une date, en francs
 * HT. Tout se calcule en cumul (TVA, retenue de garantie, remboursement de
 * l'avance), puis la situation du mois est la différence avec le cumul de la
 * précédente : les arrondis ne s'accumulent jamais, et la dernière situation
 * retombe exactement sur le marché.
 *
 * Décisions de la direction (FEUILLE-DE-ROUTE.md) : retenue de garantie de
 * 5 % par défaut, modifiable par marché ; avance de démarrage ; TVA 18 %.
 *
 * Choix d'application, à confirmer, tous réglables par marché :
 *   · la retenue s'applique au montant HT des travaux ;
 *   · l'avance se rembourse par précompte, proportionnellement aux travaux
 *     exécutés entre deux seuils (par défaut de 0 à 100 % du marché, soit au
 *     prorata) ;
 *   · le net à payer = travaux HT + TVA − retenue − remboursement d'avance.
 *
 * Montants en francs entiers, taux en points de base (500 = 5 %). Les
 * produits passent par `BigInt` : un marché de plusieurs milliards multiplié
 * par 10 000 dépasse 2^53.
 */
import { parametre } from "@/lib/parametres";
import { tauxTvaDefaut } from "@/lib/reglages";

export const PREFIXE_SITUATION = "SIT";

const DEUX = BigInt(2);
const DIX_MILLE = BigInt(10_000);

/** Les conditions d'un marché, fixées sur le projet, figées dès la première situation. */
export interface ConditionsSituation {
  /** Montant du marché, HT. */
  montantMarcheHt: number;
  /** Retenue de garantie, en points de base. */
  tauxRetenueBp: number;
  /** Avance de démarrage versée au début du marché, HT. Zéro : pas d'avance. */
  avanceDemarrage: number;
  /** Part du marché exécutée à partir de laquelle l'avance commence à se rembourser. */
  remboursementDebutBp: number;
  /** Part du marché exécutée à laquelle l'avance est entièrement remboursée. */
  remboursementFinBp: number;
  /** TVA, en points de base. */
  tauxTvaBp: number;
}

/** Conditions proposées à un marché : retenue de garantie et taxe viennent des réglages. */
export const conditionsDefaut = (): Omit<ConditionsSituation, "montantMarcheHt"> => ({
  tauxRetenueBp: parametre("retenueGarantie") * 100,
  avanceDemarrage: 0,
  remboursementDebutBp: 0,
  remboursementFinBp: 10_000,
  tauxTvaBp: tauxTvaDefaut(),
});

/** Bornes de saisie : au-delà, c'est une faute de frappe, pas une condition de marché. */
export const RETENUE_MAX_BP = 2_000;
export const TVA_MAX_BP = 5_000;

/** Montants cumulés depuis le début du marché. */
export interface Cumul {
  travauxHt: number;
  tva: number;
  retenue: number;
  remboursementAvance: number;
  netAPayer: number;
}

/** Une situation : le cumul à date, le cumul précédent, et leur différence. */
export interface Decompte {
  cumul: Cumul;
  precedent: Cumul;
  periode: Cumul;
  /** Avancement cumulé, en points de base du marché (8 750 = 87,50 %). */
  avancementBp: number;
  /** Avance restant à rembourser après cette situation. */
  avanceRestante: number;
}

export const CUMUL_NUL: Cumul = { travauxHt: 0, tva: 0, retenue: 0, remboursementAvance: 0, netAPayer: 0 };

/** a × b / c arrondi au plus proche (moitié vers le haut), en entiers exacts. a, b, c ≥ 0, c > 0. */
function produitArrondi(a: number, b: number, c: number): number {
  const n = BigInt(a) * BigInt(b);
  const d = BigInt(c);
  return Number((DEUX * n + d) / (DEUX * d));
}

/** Refus lisible d'une condition de marché, ou null si elle tient. */
export function refusConditions(c: ConditionsSituation): string | null {
  const entier = (v: number) => Number.isSafeInteger(v);
  if (!entier(c.montantMarcheHt) || c.montantMarcheHt <= 0) return "Indiquez le montant HT du marché.";
  if (!entier(c.tauxRetenueBp) || c.tauxRetenueBp < 0 || c.tauxRetenueBp > RETENUE_MAX_BP) return "La retenue de garantie va de 0 à 20 %.";
  if (!entier(c.tauxTvaBp) || c.tauxTvaBp < 0 || c.tauxTvaBp > TVA_MAX_BP) return "Le taux de TVA va de 0 à 50 %.";
  if (!entier(c.avanceDemarrage) || c.avanceDemarrage < 0) return "L'avance de démarrage est un montant positif ou nul.";
  if (c.avanceDemarrage > c.montantMarcheHt) return "L'avance de démarrage ne dépasse pas le montant du marché.";
  if (!entier(c.remboursementDebutBp) || !entier(c.remboursementFinBp)) return "Les seuils de remboursement de l'avance sont des pourcentages.";
  if (c.remboursementDebutBp < 0 || c.remboursementFinBp > 10_000 || c.remboursementDebutBp >= c.remboursementFinBp) {
    return "Le remboursement de l'avance commence avant de finir, entre 0 et 100 % du marché.";
  }
  return null;
}

/** Avance remboursée en cumul quand `travauxHt` sont exécutés. */
export function remboursementCumule(travauxHt: number, c: ConditionsSituation): number {
  if (c.avanceDemarrage === 0) return 0;
  // On compare en points de base × montant pour rester en entiers : travaux × 10 000 face à marché × seuil.
  const fait = BigInt(travauxHt) * DIX_MILLE;
  const debut = BigInt(c.montantMarcheHt) * BigInt(c.remboursementDebutBp);
  const fin = BigInt(c.montantMarcheHt) * BigInt(c.remboursementFinBp);
  if (fait <= debut) return 0;
  if (fait >= fin) return c.avanceDemarrage;
  const n = BigInt(c.avanceDemarrage) * (fait - debut);
  const d = fin - debut;
  return Number((DEUX * n + d) / (DEUX * d));
}

/** Tous les montants cumulés pour un cumul de travaux donné. */
export function cumulAu(travauxHt: number, c: ConditionsSituation): Cumul {
  const tva = produitArrondi(travauxHt, c.tauxTvaBp, 10_000);
  const retenue = produitArrondi(travauxHt, c.tauxRetenueBp, 10_000);
  const remboursementAvance = remboursementCumule(travauxHt, c);
  return { travauxHt, tva, retenue, remboursementAvance, netAPayer: travauxHt + tva - retenue - remboursementAvance };
}

/** Refus lisible d'un cumul de travaux déclaré, ou null. */
export function refusCumul(travauxHt: number, precedentHt: number, c: ConditionsSituation): string | null {
  if (!Number.isSafeInteger(travauxHt) || travauxHt <= 0) return "Indiquez le cumul HT des travaux exécutés à date.";
  if (travauxHt <= precedentHt) return "Le cumul des travaux doit dépasser celui de la situation précédente : une situation déclare ce qui s'est ajouté.";
  if (travauxHt > c.montantMarcheHt) return "Le cumul des travaux dépasse le montant du marché : passez d'abord un avenant.";
  return null;
}

/**
 * Le décompte d'une situation. `precedent` est le cumul FIGÉ de la situation
 * précédente, tel qu'enregistré : jamais recalculé.
 */
export function decompter(travauxHt: number, precedent: Cumul, c: ConditionsSituation): Decompte {
  const refus = refusConditions(c) ?? refusCumul(travauxHt, precedent.travauxHt, c);
  if (refus) throw new Error(refus);
  const cumul = cumulAu(travauxHt, c);
  const periode: Cumul = {
    travauxHt: cumul.travauxHt - precedent.travauxHt,
    tva: cumul.tva - precedent.tva,
    retenue: cumul.retenue - precedent.retenue,
    remboursementAvance: cumul.remboursementAvance - precedent.remboursementAvance,
    netAPayer: cumul.netAPayer - precedent.netAPayer,
  };
  return {
    cumul,
    precedent,
    periode,
    avancementBp: Math.floor(Number((BigInt(travauxHt) * DIX_MILLE) / BigInt(c.montantMarcheHt))),
    avanceRestante: c.avanceDemarrage - cumul.remboursementAvance,
  };
}

/** Relit un cumul enregistré en JSON ; une valeur illisible vaut zéro, jamais un flottant. */
export function lireCumul(brut: unknown): Cumul {
  const o = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
  const v = (k: keyof Cumul) => (Number.isSafeInteger(o[k]) ? (o[k] as number) : 0);
  return { travauxHt: v("travauxHt"), tva: v("tva"), retenue: v("retenue"), remboursementAvance: v("remboursementAvance"), netAPayer: v("netAPayer") };
}

/**
 * Lit un pourcentage saisi (« 5 », « 2,5 », « 18.00 ») en points de base,
 * sans passer par un flottant. Null si la saisie n'est pas un pourcentage
 * à deux décimales au plus.
 */
export function lirePourcentBp(saisie: string): number | null {
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(saisie.trim().replace(/\s*%$/, ""));
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

/** Ce que la facture d'une situation reprend de son décompte. */
export interface FactureSituation {
  designation: string;
  /** Travaux HT de la période : la seule ligne de la facture. */
  montantHt: number;
  tauxTvaBp: number;
  /** Retenue de garantie de la période, déduite du TTC. */
  retenue: number;
  /** Remboursement de l'avance sur la période, déduit du TTC. */
  avance: number;
}

/**
 * La facture d'une situation : une ligne au HT de la période, au taux du
 * marché, et les deux déductions de la période. La TVA est celle de la
 * facture (taux × HT de la période), calculée comme toute facture : elle
 * peut s'écarter d'un franc de la différence des cumuls du décompte, qui
 * reste le document de suivi du marché.
 */
export function factureDeSituation(s: {
  numero: string;
  rang: number;
  arreteeAu: string;
  decompte: Decompte;
  conditions: ConditionsSituation;
}): FactureSituation {
  const p = s.decompte.periode;
  if (!Number.isSafeInteger(p.travauxHt) || p.travauxHt <= 0) throw new Error("Cette situation ne porte aucun travaux à facturer.");
  const [a, m, j] = s.arreteeAu.split("-");
  return {
    designation: `Travaux exécutés — situation n° ${s.rang} (${s.numero}) arrêtée au ${j}/${m}/${a}`,
    montantHt: p.travauxHt,
    tauxTvaBp: s.conditions.tauxTvaBp,
    retenue: Math.max(0, p.retenue),
    avance: Math.max(0, p.remboursementAvance),
  };
}
