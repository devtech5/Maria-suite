import { exponentOf } from "./money";
import { localeNombres, reglages } from "./reglages";

const formats = new Map<string, Intl.NumberFormat>();

/** Les formats se gardent par langue : les fabriquer à chaque montant coûterait plus que le calcul. */
function format(min: number, max = min): Intl.NumberFormat {
  const locale = localeNombres();
  const cle = `${locale}${min}-${max}`;
  let f = formats.get(cle);
  if (!f) formats.set(cle, (f = new Intl.NumberFormat(locale, { minimumFractionDigits: min, maximumFractionDigits: max })));
  return f;
}

/** Un nombre ordinaire, écrit dans la langue de l'entreprise : « 1 250,5 » ou « 1,250.5 ». */
export const fmtNombre = (v: number, decimales = 3): string => format(0, decimales).format(v);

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
  return (n === 0 ? format(0, 3) : format(n)).format(montant / 10 ** n);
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
  return format(0, 3).format(Math.round(unites));
}

/** Un nombre qui n'est pas un montant : effectif, quantité, kilomètres. */
export const fmtEntier = (valeur: number) => format(0, 3).format(valeur);

/** Taux en écriture française : « 6,3 » et non « 6.3 ». */
export const fmtTaux = (taux: number) =>
  format(0, 2).format(taux);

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
