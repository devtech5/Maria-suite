/**
 * Planning de département : les règles, sans base ni React.
 *
 * Un département propose ce qu'il fera sur un ou plusieurs projets lancés ;
 * la direction valide ou renvoie. Validé, il s'inscrit au planning commun.
 */

import { ajouterJours } from "@/modules/presences/calcul";

import { heureEnMinutes } from "./calcul";

export interface LignePlanning {
  jour: string;
  /** Nuls ensemble : la journée, sans heure. */
  debutMinutes: number | null;
  finMinutes: number | null;
  projetId: string;
  activite: string;
  /** Le collaborateur désigné ; nul tant que personne ne l'est. */
  userId: string | null;
  lieu: string | null;
  /** Sur le terrain : la personne n'est pas au bureau pendant ce temps. */
  surTerrain: boolean;
}

export const LIGNES_PLANNING_MAX = 200;
/** Un planning couvre un trimestre au plus : au-delà, il ne se tient plus. */
export const JOURS_PLANNING_MAX = 92;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Une vraie date : « 2027-02-31 » a la bonne forme et n'existe pas. */
export function jourReel(jour: string): boolean {
  if (!DATE_ISO.test(jour)) return false;
  const d = new Date(`${jour}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === jour;
}

export function refusPeriode(debut: string, fin: string): string | null {
  if (!jourReel(debut) || !jourReel(fin)) return "Indiquez le début et la fin du planning.";
  if (fin < debut) return "La fin doit venir après le début.";
  if (fin > ajouterJours(debut, JOURS_PLANNING_MAX - 1)) return "Un planning couvre trois mois au plus.";
  return null;
}

/** Relit les lignes reçues du navigateur ; lève sur la première qui ne tient pas. */
export function lireLignesPlanning(brut: unknown, planning: { debut: string; fin: string; projetIds: readonly string[] }): LignePlanning[] {
  if (!Array.isArray(brut)) throw new Error("Lignes illisibles.");
  if (brut.length > LIGNES_PLANNING_MAX) throw new Error(`${LIGNES_PLANNING_MAX} lignes au plus.`);
  const texte = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  return brut
    .map((l: Record<string, unknown> | null, i): LignePlanning => {
      const refus = (m: string) => new Error(`Ligne ${i + 1} : ${m}`);
      const jour = texte(l?.jour, 10);
      if (!jourReel(jour) || jour < planning.debut || jour > planning.fin) throw refus("le jour doit tomber dans la période du planning.");
      const debut = texte(l?.debut, 5);
      const fin = texte(l?.fin, 5);
      if (Boolean(debut) !== Boolean(fin)) throw refus("indiquez les deux heures, ou aucune.");
      const debutMinutes = debut ? heureEnMinutes(debut) : null;
      const finMinutes = fin ? heureEnMinutes(fin) : null;
      if (debut && (debutMinutes === null || finMinutes === null)) throw refus("heure illisible.");
      if (debutMinutes !== null && finMinutes !== null && finMinutes <= debutMinutes) throw refus("la fin doit venir après le début.");
      const projetId = texte(l?.projetId, 36);
      if (!planning.projetIds.includes(projetId)) throw refus("choisissez l'un des projets du planning.");
      const activite = texte(l?.activite, 160);
      if (activite.length < 2) throw refus("décrivez l'activité.");
      const userId = texte(l?.userId, 36);
      if (userId && !UUID.test(userId)) throw refus("collaborateur inconnu.");
      return { jour, debutMinutes, finMinutes, projetId, activite, userId: userId || null, lieu: texte(l?.lieu, 160) || null, surTerrain: l?.surTerrain === true };
    })
    .sort((a, b) => a.jour.localeCompare(b.jour) || (a.debutMinutes ?? -1) - (b.debutMinutes ?? -1));
}

/** Deux lignes à la même heure pour la même personne. Rend le rang de la seconde, ou -1. */
export function doubleReservation(lignes: readonly LignePlanning[]): number {
  return lignes.findIndex((b, i) =>
    lignes.slice(0, i).some((a) => a.userId && a.userId === b.userId && a.jour === b.jour && a.debutMinutes !== null && b.debutMinutes !== null && a.debutMinutes < b.finMinutes! && b.debutMinutes < a.finMinutes!),
  );
}

// ------------------------------------------------------------- circuit

export type StatutPlanningDepartement = "brouillon" | "propose" | "valide" | "a_corriger";
export const STATUTS_DEPARTEMENT: Record<StatutPlanningDepartement, { libelle: string; ton: "neutre" | "alerte" | "valide" | "danger" }> = {
  brouillon: { libelle: "Brouillon", ton: "neutre" },
  propose: { libelle: "À valider", ton: "alerte" },
  valide: { libelle: "Validé", ton: "valide" },
  a_corriger: { libelle: "À corriger", ton: "danger" },
};

export type GesteDepartement = "proposer" | "valider" | "renvoyer";
const APRES: Record<GesteDepartement, StatutPlanningDepartement> = { proposer: "propose", valider: "valide", renvoyer: "a_corriger" };
export const statutApres = (g: GesteDepartement): StatutPlanningDepartement => APRES[g];
export const gesteConnu = (g: string): g is GesteDepartement => Object.hasOwn(APRES, g);

export interface ActeurDepartement {
  userId: string;
  estProprietaire: boolean;
  /** Département de sa fiche au Personnel. */
  serviceId: string | null;
  /** Droit `planning.departement.valider`. */
  valide: boolean;
}

export const preparePour = (a: ActeurDepartement, serviceId: string): boolean => a.estProprietaire || a.valide || a.serviceId === serviceId;

/**
 * Un brouillon ne se voit que du département et de la direction ; proposé ou
 * validé, tout le monde le lit, comme le planning commun où il s'inscrit.
 */
export const voitPlanning = (a: ActeurDepartement, p: { serviceId: string; statut: string }): boolean => p.statut === "propose" || p.statut === "valide" || preparePour(a, p.serviceId);

/** Qui propose ne valide pas sa propre proposition, sauf le propriétaire. Un planning validé se rouvre par un renvoi. */
export function gestesDepartement(p: { serviceId: string; statut: StatutPlanningDepartement; proposeParUserId: string | null }, a: ActeurDepartement): { modifier: boolean; gestes: GesteDepartement[] } {
  const modifier = (p.statut === "brouillon" || p.statut === "a_corriger") && preparePour(a, p.serviceId);
  const decide = a.estProprietaire || (a.valide && p.proposeParUserId !== a.userId);
  if (modifier) return { modifier, gestes: ["proposer"] };
  if (p.statut === "propose" && decide) return { modifier, gestes: ["valider", "renvoyer"] };
  if (p.statut === "valide" && (a.estProprietaire || a.valide)) return { modifier, gestes: ["renvoyer"] };
  return { modifier, gestes: [] };
}
