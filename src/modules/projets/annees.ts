/**
 * À quelles années appartient un projet. Règle pure, la même partout.
 *
 * Un projet n'est jamais recopié d'une année sur l'autre : c'est la même
 * fiche, le même budget, le même historique, visible chaque année où il a
 * vécu. Ouvert (en préparation, en cours, suspendu), il passe de lui-même à
 * l'année suivante. Terminé ou annulé, il s'arrête à l'année de sa clôture.
 */
import type { StatutProjet } from "./schema";

export interface VieProjet {
  statut: StatutProjet;
  /** Début du projet ; à défaut, sa création compte. */
  debut: string | null;
  creeLe: string;
  /** Jour où il s'est terminé ou a été annulé ; nul tant qu'il est ouvert. */
  closLe: string | null;
}

const anneeDe = (iso: string) => Number(iso.slice(0, 4));

export const projetClos = (statut: StatutProjet): boolean => statut === "termine" || statut === "annule";

/** Première et dernière année du projet ; `fin` nulle tant qu'il est ouvert. */
export function anneesDuProjet(p: VieProjet): { debut: number; fin: number | null } {
  const debut = anneeDe(p.debut ?? p.creeLe);
  if (!projetClos(p.statut)) return { debut, fin: null };
  const fin = p.closLe ? anneeDe(p.closLe) : debut;
  // Annulé avant même d'avoir commencé : il n'a vécu que l'année de son annulation.
  return { debut: Math.min(debut, fin), fin };
}

/**
 * Le projet figure-t-il dans la liste de cette année ? Un projet ouvert figure
 * toujours dans l'année en cours et les suivantes, même s'il démarre plus
 * tard : rien de ce qui reste à faire ne doit disparaître.
 */
export function projetDansAnnee(p: VieProjet, annee: number, anneeEnCours: number): boolean {
  const { debut, fin } = anneesDuProjet(p);
  if (fin !== null) return debut <= annee && annee <= fin;
  return annee >= anneeEnCours || debut <= annee;
}

/** Ce que la carte dit du passage d'une année à l'autre ; nul s'il n'y a rien à dire. */
export function mentionAnnee(p: VieProjet, annee: number, anneeEnCours: number): string | null {
  const { debut, fin } = anneesDuProjet(p);
  if (debut > annee) return `Démarre en ${debut}`;
  if (annee < anneeEnCours && (fin === null || fin > annee)) return `Reconduit en ${annee + 1}`;
  if (debut < annee) return `Reconduit de ${annee - 1}`;
  return null;
}

/** Années à proposer, la plus récente d'abord : l'année en cours, la suivante, et celles où un projet a vécu. */
export function anneesProposees(projets: readonly VieProjet[], anneeEnCours: number): number[] {
  const annees = new Set([anneeEnCours, anneeEnCours + 1]);
  for (const p of projets) {
    const { debut, fin } = anneesDuProjet(p);
    // Une année mal saisie (« 0026 ») ne doit pas dérouler vingt siècles de boutons.
    for (let a = Math.max(debut, anneeEnCours - 30); a <= Math.min(fin ?? anneeEnCours, anneeEnCours); a++) annees.add(a);
  }
  return [...annees].sort((a, b) => b - a);
}

/**
 * L'année demandée dans l'adresse. Sans choix, l'année en cours ; mais une
 * recherche sans année porte sur toutes, sinon un projet terminé l'an dernier
 * passerait pour introuvable.
 */
export function anneeChoisie(brut: unknown, proposees: readonly number[], anneeEnCours: number, recherche: boolean): number | "toutes" {
  if (brut === "toutes") return "toutes";
  return proposees.find((a) => String(a) === brut) ?? (recherche ? "toutes" : anneeEnCours);
}

/** Pour créer un projet à partir d'un autre : l'année visée et le début proposé. */
export function repriseProjet(p: VieProjet, aujourdhui: string): { annee: number; debut: string } {
  const enCours = anneeDe(aujourdhui);
  const annee = Math.max(enCours, (anneesDuProjet(p).fin ?? enCours) + 1);
  return { annee, debut: annee > enCours ? `${annee}-01-01` : aujourdhui };
}
