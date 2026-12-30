import { exponentOf } from "./money";
import { reglages } from "./reglages";

const nombre = new Intl.NumberFormat("fr-FR");
const aDecimales = new Map<number, Intl.NumberFormat>();

/** Le format des montants d'une devise à centimes : « 1 250,50 », zéros compris. */
function formatADecimales(n: number): Intl.NumberFormat {
  let f = aDecimales.get(n);
  if (!f) aDecimales.set(n, (f = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: n, maximumFractionDigits: n })));
  return f;
}

/**
 * Affichage compact d'un montant, sans devise : « 2 900 » en francs CFA,
 * « 29,00 » en euros. Le montant arrive dans la plus petite unité de la devise.
 *
 * Pour un MONTANT seulement : un effectif, une quantité ou une durée passe par
 * `fmtEntier`, sinon il serait divisé par cent hors zone franc.
 *
 * Le suffixe est porté par l'en-tête de colonne ou le libellé voisin,
 * jamais répété sur chaque ligne d'un tableau.
 */
export const fmt = (montant: number): string => {
  const n = exponentOf(reglages().devise);
  return n === 0 ? nombre.format(montant) : formatADecimales(n).format(montant / 10 ** n);
};

/**
 * Abrège les grands montants pour les indicateurs de tête, où la précision
 * au franc près n'apporte rien : « 48,8 M » plutôt que « 48 750 450 ».
 */
export function fmtCompact(montant: number): string {
  const unites = montant / 10 ** exponentOf(reglages().devise);
  const absolu = Math.abs(unites);
  if (absolu >= 1_000_000_000) return `${(unites / 1_000_000_000).toFixed(1).replace(".", ",")} Md`;
  if (absolu >= 1_000_000) return `${(unites / 1_000_000).toFixed(1).replace(".", ",")} M`;
  if (absolu >= 10_000) return `${Math.round(unites / 1000)} k`;
  return nombre.format(Math.round(unites));
}

/** Un nombre qui n'est pas un montant : effectif, quantité, kilomètres. */
export const fmtEntier = (valeur: number) => nombre.format(valeur);

/** Taux en écriture française : « 6,3 » et non « 6.3 ». */
export const fmtTaux = (taux: number) =>
  new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(taux);

/**
 * Taux stocké en points de base, rendu en pourcentage : 1800 → « 18 % ».
 *
 * Les taux voyagent en entiers depuis la base jusqu'au calcul ; la division
 * par cent n'a lieu qu'ici, au moment de l'affichage, où plus rien n'est
 * recalculé derrière.
 */
export const fmtTauxBp = (pointsDeBase: number) =>
  `${fmtTaux(pointsDeBase / 100)} %`;

/**
 * Date ISO du jour comptable en écriture française : « 2026-08-23 » → « 23/08/2026 ».
 *
 * Découpage de chaîne et non `new Date` : une colonne `date` PostgreSQL n'a pas
 * d'heure, et la passer par un objet Date la décale d'un jour dès que le fuseau
 * du serveur est à l'ouest d'Abidjan.
 */
export function fmtDateIso(iso: string): string {
  const [annee, mois, jour] = iso.split("-");
  return jour ? `${jour}/${mois}/${annee}` : iso;
}

/**
 * Période courte : « 03/10 → 06/10/2026 » dans une même année, les deux
 * années sinon. La même année répétée deux fois ne dit rien de plus.
 */
export function fmtPeriode(debutIso: string, finIso: string): string {
  if (debutIso.slice(0, 4) === finIso.slice(0, 4)) {
    return `${fmtDateIso(debutIso).slice(0, 5)} → ${fmtDateIso(finIso)}`;
  }
  return `${fmtDateIso(debutIso)} → ${fmtDateIso(finIso)}`;
}
