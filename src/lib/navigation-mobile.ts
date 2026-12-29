/**
 * Navigation du téléphone : la barre d'onglets du bas et le bouton « + ».
 *
 * Sous `lg`, la barre latérale n'a pas la place : elle passe en tiroir, et une
 * barre d'onglets, à portée du pouce, garde l'essentiel sous la main —
 * Accueil, Validations, « + », Messagerie, Menu.
 *
 * Règles pures : ce qui s'affiche se décide sur les entrées de menu visibles
 * pour la session (`groupesVisibles`), donc avec les mêmes droits, modules
 * ouverts et entrées masquées que la barre latérale. Testées seules.
 */

export type OngletMobile = "accueil" | "validations" | "messagerie" | null;

/** L'onglet allumé pour un chemin ; aucun si la page n'en relève pas. */
export function ongletActif(chemin: string): OngletMobile {
  if (chemin === "/accueil") return "accueil";
  if (chemin === "/validations" || chemin.startsWith("/validations/")) return "validations";
  if (chemin === "/messagerie" || chemin.startsWith("/messagerie/")) return "messagerie";
  return null;
}

export interface ActionRapide {
  href: string;
  libelle: string;
  detail: string;
  /** L'entrée de menu qui doit être visible pour que l'action le soit. */
  entree: string;
}

/**
 * Le « + » : les gestes de tous les jours, chacun vers l'écran où il se fait.
 * L'ordre est celui de la fréquence d'usage sur le terrain.
 */
export const ACTIONS_RAPIDES: readonly ActionRapide[] = [
  { href: "/tresorerie/caisse", libelle: "Bon de caisse", detail: "Demander une avance d'argent ou suivre ses bons", entree: "/tresorerie/caisse" },
  { href: "/taches/rapport", libelle: "Rapport du jour", detail: "Ce qui a été fait aujourd'hui", entree: "/taches" },
  { href: "/commercial/activite", libelle: "Visite ou rendez-vous", detail: "Noter une visite de chantier, un appel, un rendez-vous", entree: "/commercial/activite" },
  { href: "/presences/permissions", libelle: "Permission ou absence", detail: "Demander quelques heures ou quelques jours", entree: "/presences" },
  { href: "/taches", libelle: "Tâches", detail: "Ce qui est à faire, par qui et pour quand", entree: "/taches" },
  { href: "/messagerie", libelle: "Message", detail: "Écrire à un collègue ou à un groupe", entree: "/messagerie" },
  { href: "/pv/nouveau", libelle: "Procès-verbal", detail: "Rédiger un PV ou un compte rendu", entree: "/pv" },
];

/** Les actions du « + » ouvertes à la session, d'après les entrées de menu qu'elle voit. */
export function actionsRapides(entreesVisibles: ReadonlySet<string>): ActionRapide[] {
  return ACTIONS_RAPIDES.filter((a) => entreesVisibles.has(a.entree));
}

/** Pastille d'un onglet : rien à zéro, plafonnée comme celle de la cloche. */
export function pastille(nombre: number | null): string | null {
  if (!nombre || nombre <= 0) return null;
  return nombre > 99 ? "99+" : String(nombre);
}
