import { GROUPES_MODULES } from "@/lib/navigation";

import { CHAPITRES_EQUIPE } from "./chapitres-equipe";
import { CHAPITRES_GESTION } from "./chapitres-gestion";
import { CHAPITRES_TOUS } from "./chapitres-tous";
import type { Chapitre } from "./regles";
import { deLaDirection, domainesTexte, laDirection, nomApplication, reglages } from "@/lib/reglages";

/** Rang de chaque entrée dans le menu : le guide se lit dans le même ordre. */
const RANG_MENU = new Map(GROUPES_MODULES.flatMap((g) => g.modules).map((m, i) => [m.href, i]));

/**
 * Tous les chapitres du guide : ceux de tous d'abord, puis un par entrée du
 * menu, dans l'ordre du menu. Une entrée absente du menu passe en dernier.
 */
export const CHAPITRES: Chapitre[] = [
  ...CHAPITRES_TOUS,
  ...[...CHAPITRES_EQUIPE, ...CHAPITRES_GESTION].sort(
    (a, b) => (RANG_MENU.get(a.entree ?? "") ?? Number.MAX_SAFE_INTEGER) - (RANG_MENU.get(b.entree ?? "") ?? Number.MAX_SAFE_INTEGER),
  ),
];

const PAR_CLE = new Map(CHAPITRES.map((c) => [c.cle, c]));

/**
 * Le guide est écrit pour MARIA GROUP ; chez une autre entreprise, le nom de
 * l'application, les adresses et le titre du dirigeant y deviennent les siens.
 */
function personnaliser<T>(valeur: T): T {
  if (typeof valeur === "string") {
    return valeur
      .replaceAll("@maria-groupe.com", domainesTexte())
      .replaceAll("maria-groupe.com", reglages().domaines.join(" ou "))
      .replaceAll("Maria Suite", nomApplication())
      .replaceAll("MARIA GROUP", reglages().nomCourt)
      .replaceAll("de la Présidente", deLaDirection())
      .replaceAll("la Présidente", laDirection()) as T;
  }
  if (Array.isArray(valeur)) return valeur.map(personnaliser) as T;
  if (valeur && typeof valeur === "object") return Object.fromEntries(Object.entries(valeur).map(([c, v]) => [c, personnaliser(v)])) as T;
  return valeur;
}

export function chapitre(cle: string): Chapitre | undefined {
  const c = PAR_CLE.get(cle);
  return c && (reglages().marque === "maria" ? c : personnaliser(c));
}

/** Tous les chapitres, aux noms de l'entreprise. */
export const chapitres = (): Chapitre[] => (reglages().marque === "maria" ? CHAPITRES : CHAPITRES.map(personnaliser));

/** Racine de menu de chaque entrée, pour situer le « ? » d'une page. */
export const RACINES = new Map(GROUPES_MODULES.flatMap((g) => g.modules).map((m) => [m.href, m.racine]));
