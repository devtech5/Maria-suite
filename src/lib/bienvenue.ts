import { fuseauEntreprise, nomApplication } from "@/lib/reglages";

/**
 * Le mot d'accueil affiché juste après une connexion réussie.
 *
 * Tournures neutres : le compte ne dit pas s'il faut écrire « le bienvenu »
 * ou « la bienvenue ».
 */

/** Durée d'affichage : le temps de lire deux lignes, puis l'écran suivant s'ouvre. */
export const DUREE_BIENVENUE_MS = 3500;

/**
 * - `premiere` : ce compte ne s'était jamais connecté ;
 * - `jour` : première connexion de la journée ;
 * - `retour` : déjà connecté plus tôt dans la journée.
 */
export type MomentConnexion = "premiere" | "jour" | "retour";

/** Heure (0 à 23) à Abidjan. */
function heure(instant: Date): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: fuseauEntreprise(), hour: "2-digit", hourCycle: "h23" }).format(instant));
}

/** « Bonjour » de 4 h à midi, « Bonsoir » ensuite : l'usage ivoirien, où l'après-midi se salue déjà d'un bonsoir. */
export function salutation(instant: Date): "Bonjour" | "Bonsoir" {
  const h = heure(instant);
  return h >= 4 && h < 12 ? "Bonjour" : "Bonsoir";
}

export function motDeBienvenue(nom: string, moment: MomentConnexion, instant: Date): { titre: string; message: string } {
  const salut = salutation(instant);
  const h = heure(instant);
  const souhait = salut === "Bonjour" ? "Excellente journée à vous." : h >= 12 && h < 17 ? "Excellent après-midi à vous." : "Excellente soirée à vous.";
  const message = {
    premiere: `Bienvenue dans ${nomApplication()}. ${souhait}`,
    jour: `C'est un plaisir de vous retrouver. ${souhait}`,
    retour: "Vous revoilà parmi nous. Merci d'être de retour.",
  }[moment];
  return { titre: `${salut} ${nom}`.trim(), message };
}

/** Situe la connexion courante d'après la date de la précédente (nulle s'il n'y en a pas). */
export function momentConnexion(precedente: Date | null, instant: Date): MomentConnexion {
  if (!precedente) return "premiere";
  const jour = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: fuseauEntreprise() }).format(d);
  return jour(precedente) === jour(instant) ? "retour" : "jour";
}
