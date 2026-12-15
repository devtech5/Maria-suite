/**
 * Thème d'affichage : clair, sombre, ou celui de l'appareil.
 *
 * Les valeurs sont celles de l'attribut `data-theme` posé sur `<html>` et de
 * la copie gardée par le navigateur (`localStorage`, clé `maria-theme`) :
 * `light` n'y figure jamais, l'absence d'attribut vaut clair. Le compte en
 * garde l'original (`users.theme`), si bien que le choix suit la personne
 * d'un appareil à l'autre.
 */
export const THEMES = ["light", "dark", "auto"] as const;
export type Theme = (typeof THEMES)[number];

export const CLE_THEME_LOCALE = "maria-theme";

/** Toute valeur inconnue — ou absente — retombe sur le clair. */
export function themeValide(valeur: unknown): Theme {
  return valeur === "dark" || valeur === "auto" ? valeur : "light";
}

/**
 * Thème lu en base. Nul : la personne n'a encore rien choisi depuis que le
 * compte retient le thème — le navigateur garde alors la main, et son choix
 * remonte au compte.
 */
export function themeDuCompte(valeur: string | null | undefined): Theme | null {
  return valeur == null ? null : themeValide(valeur);
}
