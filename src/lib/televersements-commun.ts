/**
 * Envoi d'un fichier AVANT son formulaire, avec sa progression : ce que le
 * navigateur et le serveur partagent. Sans dépendance.
 *
 * Une action serveur ne dit pas où en est l'envoi : `fetch` ne rend aucune
 * progression montante. Le fichier part donc seul, dès qu'il est choisi, par
 * une requête qui la rend (`POST /api/televersements`) ; le serveur le garde
 * de côté et rend un jeton signé. Le formulaire envoie ensuite le jeton à la
 * place du fichier, et l'action le retrouve (`resoudreTeleversements`).
 */

/** Valeur d'un champ de formulaire qui désigne un fichier déjà envoyé. */
export const PREFIXE_JETON = "televersement:";

/** Adresse de l'envoi. */
export const ROUTE_TELEVERSEMENTS = "/api/televersements";

/**
 * En-têtes de l'envoi. Un en-tête maison oblige le navigateur à demander la
 * permission avant tout envoi venu d'un autre site : la requête ne part pas.
 */
export const EN_TETE_NOM = "x-televersement-nom";

/** Un fichier envoyé reste repris pendant ce délai, puis il est effacé. */
export const DUREE_TELEVERSEMENT_HEURES = 24;

export function estJeton(valeur: unknown): valeur is string {
  return typeof valeur === "string" && valeur.startsWith(PREFIXE_JETON);
}

/**
 * Empreinte d'un fichier choisi, pour retrouver son jeton au moment où le
 * formulaire part : le navigateur peut rendre un autre objet `File` pour le
 * même fichier.
 */
export function empreinteFichier(f: { name: string; size: number; type: string; lastModified: number }): string {
  return `${f.name}|${f.size}|${f.type}|${f.lastModified}`;
}

/**
 * Remplace, dans les entrées d'un formulaire, chaque fichier déjà envoyé par
 * son jeton. Ne touche qu'aux champs nommés : un fichier d'un autre champ
 * part tel quel, son action ne sait pas lire un jeton.
 */
export function substituerJetons<V>(
  entrees: readonly [string, V][],
  champs: ReadonlySet<string>,
  jetonDe: (valeur: V) => string | null,
): [string, V | string][] {
  return entrees.map(([cle, valeur]) => {
    if (!champs.has(cle)) return [cle, valeur];
    const jeton = jetonDe(valeur);
    return [cle, jeton ? `${PREFIXE_JETON}${jeton}` : valeur];
  });
}
