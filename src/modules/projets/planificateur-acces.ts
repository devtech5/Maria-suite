import "server-only";

import { accesChantier } from "./journal-acces";
import { peutGererEquipe } from "./terrain-regles";

/**
 * Qui agit sur le planning d'un projet : le chef de projet et l'encadrement
 * (`projet.gerer`) le bâtissent ; l'équipe en poste relève l'avancement ; qui
 * consulte les projets le lit.
 */
export async function accesPlanificateur(projetId: string) {
  const a = await accesChantier(projetId);
  if (!a) return null;
  const ouvert = a.projet.statut !== "annule";
  const planifier = a.gestionnaire || peutGererEquipe({ userId: a.session.userId, gestionnaire: a.gestionnaire }, a.projet);
  return { ...a, planifier: ouvert && planifier, avancer: ouvert && (planifier || a.rediger) };
}
