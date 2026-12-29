import { fmt, fmtCompact, fmtEntier } from "@/lib/format";

import { definition, type CleBilan, type Comparaison } from "./regles";

/** Les chiffres du bilan en toutes lettres, pour l'écran comme pour le papier. */

export function valeurBilan(cle: CleBilan, v: number | null, entier = false): string {
  if (v === null) return "—";
  const unite = definition(cle).unite;
  return unite === "taux" ? `${fmtEntier(v)} %` : unite === "montant" ? (entier ? fmt(v) : fmtCompact(v)) : fmtEntier(v);
}

const signe = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");

export function ecartBilan(c: Comparaison, entier = false): string {
  if (c.ecart === null) return "—";
  const unite = definition(c.cle).unite;
  const absolu = Math.abs(c.ecart);
  const texte = unite === "montant" ? (entier ? fmt(absolu) : fmtCompact(absolu)) : fmtEntier(absolu);
  return `${signe(c.ecart)}${texte}${unite === "taux" ? ` pt${absolu > 1 ? "s" : ""}` : ""}`;
}

/** L'évolution, ou la raison pour laquelle il n'y en a pas : jamais un écart contre un point inconnu. */
export function evolution(c: Comparaison): string {
  if (c.etat === "absent") return c.valeur === null ? "Sans objet" : "Pas de point précédent";
  if (c.etat === "partiel") return "Point précédent incomplet";
  if (c.etat === "part") return c.atteint === null ? "Pas de point précédent" : `${fmtEntier(c.atteint)} % atteint`;
  if (c.sens === "stable") return "Stable";
  const fleche = (c.ecart ?? 0) > 0 ? "▲" : "▼";
  return `${fleche} ${c.pourcent === null ? ecartBilan(c).replace(/^[+−]/, "") : `${fmtEntier(Math.abs(c.pourcent))} %`}`;
}
