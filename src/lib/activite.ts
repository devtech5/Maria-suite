/**
 * Règles de l'indicateur d'activité (`src/components/coque/indicateur-activite.tsx`),
 * sans React : ce qui se teste.
 */

/** Ce qu'on lit des en-têtes d'une requête : `Headers` en est un. */
export interface EnTetesRequete {
  has(nom: string): boolean;
}

/**
 * Une requête allume la barre si c'est une requête de Next — navigation
 * (`rsc`) ou action serveur (`next-action`) — partie juste après un geste.
 * Le préchargement des liens, lui, travaille en silence.
 */
export function requeteSuivie(enTetes: EnTetesRequete, depuisGesteMs: number, delaiMs: number): boolean {
  if (depuisGesteMs < 0 || depuisGesteMs > delaiMs) return false;
  if (enTetes.has("next-router-prefetch") || enTetes.has("next-router-segment-prefetch")) return false;
  return enTetes.has("next-action") || enTetes.has("rsc");
}

/** Ce qu'on lit d'un lien : `HTMLAnchorElement` en est un. */
export interface LienLu {
  href: string;
  target: string;
  hasAttribute(nom: string): boolean;
}

/**
 * Le lien mène-t-il à un autre écran de l'application, ouvert dans le même
 * onglet ? Pas un téléchargement, pas un autre site, pas une ancre de la page
 * courante, pas la page où l'on est déjà.
 */
export function lienDeNavigation(lien: LienLu, ici: { href: string; origin: string }): boolean {
  if (!lien.href || lien.hasAttribute("download")) return false;
  if (lien.target && lien.target !== "_self") return false;
  let cible: URL;
  try {
    cible = new URL(lien.href, ici.href);
  } catch {
    return false;
  }
  if (cible.origin !== ici.origin) return false;
  // Fichiers, impressions et exports s'ouvrent hors de la navigation de l'application.
  if (/^\/(fichiers|api|imprimer)\//.test(cible.pathname)) return false;
  const courante = new URL(ici.href);
  return cible.pathname !== courante.pathname || cible.search !== courante.search;
}

/** Ce qui se clique : l'onde du clic part de ces éléments, et d'eux seuls. */
export const SELECTEUR_CLIQUABLE = [
  "a[href]",
  "button",
  "summary",
  "label",
  "select",
  '[role="button"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="option"]',
  '[role="switch"]',
  '[role="checkbox"]',
  'input[type="checkbox"]',
  'input[type="radio"]',
  'input[type="submit"]',
  'input[type="button"]',
  'input[type="file"]',
].join(",");

/** L'élément touché est-il (dans) quelque chose qui se clique, et qui n'est pas désactivé ? */
export function cibleCliquable(element: Element): boolean {
  const cible = element.closest(SELECTEUR_CLIQUABLE);
  if (!cible) return false;
  if (cible.matches(":disabled") || cible.getAttribute("aria-disabled") === "true") return false;
  return true;
}
