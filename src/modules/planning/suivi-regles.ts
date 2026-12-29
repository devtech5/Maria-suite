/**
 * Suivi de la Présidente : les règles, sans base ni React.
 *
 * Une ligne non réalisée revient d'elle-même au plan de la semaine suivante,
 * sans rien recopier : elle y figure de sa première semaine à celle où elle
 * se clôt.
 */

import { ajouterJours } from "@/modules/presences/calcul";
import { LIBELLE_PRIORITE, type Priorite } from "@/modules/taches/calcul";

/** Les huit rubriques du plan d'action hebdomadaire, dans l'ordre du modèle. */
export const RUBRIQUES = {
  strategique: "Priorité stratégique du PDG",
  administratif: "Dossier administratif / juridique",
  projet: "Suivi projet / chantier / activité",
  reunion: "Réunion ou rendez-vous important",
  relance: "Relance d'un responsable / partenaire",
  courrier: "Courrier / document à préparer",
  risque: "Problème / risque à résoudre",
  suivante: "Action à préparer pour S+1",
} as const;
export type Rubrique = keyof typeof RUBRIQUES;
export const rubriqueConnue = (r: unknown): r is Rubrique => typeof r === "string" && Object.hasOwn(RUBRIQUES, r);

export const STATUTS_SUIVI = {
  en_attente: { libelle: "En attente", ton: "neutre" },
  en_cours: { libelle: "En cours", ton: "marque" },
  realisee: { libelle: "Réalisée", ton: "valide" },
  bloquee: { libelle: "Bloquée", ton: "danger" },
  reportee: { libelle: "Reportée", ton: "alerte" },
} as const;
export type StatutSuivi = keyof typeof STATUTS_SUIVI;
export const statutSuiviConnu = (s: unknown): s is StatutSuivi => typeof s === "string" && Object.hasOwn(STATUTS_SUIVI, s);
export const prioriteConnue = (p: unknown): p is Priorite => typeof p === "string" && Object.hasOwn(LIBELLE_PRIORITE, p);

/** Au plan d'action, une ligne en attente se lit « À faire », comme sur le modèle. */
export const libelleAuPlan = (s: StatutSuivi): string => (s === "en_attente" ? "À faire" : STATUTS_SUIVI[s].libelle);

/** Ce que la tâche du responsable change au statut : finie, la ligne est réalisée ; démarrée, elle est en cours. */
export function statutEffectif(statut: StatutSuivi, tache: "a_faire" | "en_cours" | "terminee" | "annulee" | null): StatutSuivi {
  if (statut === "realisee" || tache === "terminee") return "realisee";
  return statut === "en_attente" && tache === "en_cours" ? "en_cours" : statut;
}

export interface LigneDatee {
  jour: string;
  /** Jour de clôture, nul tant qu'elle est ouverte. */
  closeJour: string | null;
}

/** La ligne figure-t-elle au plan de la semaine qui commence ce lundi ? */
export const auPlan = (l: LigneDatee, lundi: string): boolean => l.jour <= ajouterJours(lundi, 6) && (l.closeJour === null || l.closeJour >= lundi);
/** Reprise d'une semaine précédente. */
export const reprise = (l: LigneDatee, lundi: string): boolean => l.jour < lundi;

export const enRetard = (l: { echeance: string | null; statut: StatutSuivi }, aujourdhui: string): boolean => l.statut !== "realisee" && l.echeance !== null && l.echeance < aujourdhui;

const RANG: Record<string, number> = { urgente: 0, haute: 1, normale: 2, basse: 3 };
export function comparerSuivi(a: { priorite: string; echeance: string | null; jour: string }, b: { priorite: string; echeance: string | null; jour: string }): number {
  return RANG[a.priorite] - RANG[b.priorite] || (a.echeance ?? "9999").localeCompare(b.echeance ?? "9999") || a.jour.localeCompare(b.jour);
}

export const VUES_SUIVI = { reunions: "Réunions", decisions: "Décisions", plan: "Plan d'action" } as const;
export type VueSuivi = keyof typeof VUES_SUIVI;
export const vueSuivi = (v: unknown): VueSuivi => (typeof v === "string" && Object.hasOwn(VUES_SUIVI, v) ? (v as VueSuivi) : "plan");
