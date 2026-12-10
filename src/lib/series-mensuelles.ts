/**
 * Séries mensuelles des graphiques du tableau de bord.
 *
 * La base ne rend que les mois où il s'est passé quelque chose ; un graphique
 * qui sauterait un mois vide mentirait sur la tendance. On part donc de la
 * liste complète des mois et on la remplit.
 */

const MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/** Les `n` derniers mois jusqu'à celui de `aujourdhui` inclus, au format `AAAA-MM`, du plus ancien au plus récent. */
export function moisGlissants(aujourdhui: string, n: number): string[] {
  const annee = Number(aujourdhui.slice(0, 4));
  const mois = Number(aujourdhui.slice(5, 7)) - 1;
  const liste: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const total = annee * 12 + mois - i;
    const a = Math.floor(total / 12);
    const m = total - a * 12;
    liste.push(`${a}-${String(m + 1).padStart(2, "0")}`);
  }
  return liste;
}

/** « 2026-12 » devient « déc. ». */
export function libelleMois(cle: string): string {
  return MOIS_COURTS[Number(cle.slice(5, 7)) - 1] ?? cle;
}

/** Une valeur par mois de la liste, zéro pour un mois sans ligne. Les montants restent entiers. */
export function remplir(mois: readonly string[], lignes: readonly { mois: string; total: number }[]): number[] {
  const parMois = new Map<string, number>();
  for (const l of lignes) parMois.set(l.mois, (parMois.get(l.mois) ?? 0) + Math.trunc(l.total));
  return mois.map((m) => parMois.get(m) ?? 0);
}

/**
 * Variation du dernier mois sur l'avant-dernier, en pour cent entier.
 * Nulle quand le mois de référence est à zéro : « +∞ % » n'apprend rien.
 */
export function variation(valeurs: readonly number[]): number | null {
  if (valeurs.length < 2) return null;
  const avant = valeurs[valeurs.length - 2];
  const apres = valeurs[valeurs.length - 1];
  if (avant === 0) return null;
  return Math.round(((apres - avant) * 100) / Math.abs(avant));
}
