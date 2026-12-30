import { estRolePdg } from "@/lib/droits/catalogue";
import { parametre } from "@/lib/parametres";
import { ajouterJours, jourSemaine } from "@/modules/presences/calcul";

/**
 * Avertissements et sanctions, règles pures : l'échelle, la procédure et ses
 * délais, qui voit et qui fait quoi. Tirées du règlement intérieur de
 * novembre 2026 (articles 30 à 35).
 *
 * Rien ici ne part tout seul : un retard ne produit jamais de sanction, une
 * personne rapporte des faits et une autre décide.
 */

// ------------------------------------------------------------- référentiels

export const CATEGORIES = {
  retards: { libelle: "Retards ou absences irréguliers ou répétés", lourde: false },
  instruction: { libelle: "Refus d'exécuter une instruction relevant de ses fonctions", lourde: false },
  negligence: { libelle: "Négligence ayant causé un préjudice", lourde: false },
  securite: { libelle: "Non-respect des consignes d'hygiène et de sécurité, équipements de protection compris", lourde: false },
  biens: { libelle: "Usage personnel des biens de l'entreprise sans autorisation", lourde: false },
  informatique: { libelle: "Violation des règles d'informatique ou de confidentialité", lourde: false },
  comportement: { libelle: "Comportement irrespectueux envers un collègue, un supérieur, un client ou un visiteur", lourde: false },
  autre: { libelle: "Autre manquement", lourde: false },
  vol: { libelle: "Vol, détournement de fonds ou de biens", lourde: true },
  falsification: { libelle: "Falsification de documents ou de pièces comptables", lourde: true },
  violence: { libelle: "Violence physique", lourde: true },
  harcelement: { libelle: "Harcèlement établi", lourde: true },
  divulgation: { libelle: "Divulgation volontaire d'informations confidentielles", lourde: true },
  engagement: { libelle: "Engagement de l'entreprise sans délégation", lourde: true },
  concurrence: { libelle: "Concurrence déloyale", lourde: true },
  ivresse: { libelle: "Ivresse répétée au travail", lourde: true },
  danger: { libelle: "Mise en danger délibérée d'autrui", lourde: true },
} as const;
export type Categorie = keyof typeof CATEGORIES;
export const estCategorie = (v: unknown): v is Categorie => typeof v === "string" && Object.hasOwn(CATEGORIES, v);

/** L'échelle, de la plus légère à la plus lourde. `jours` : bornes d'une mise à pied, en jours de calendrier. */
export const SANCTIONS = {
  avertissement: { libelle: "Avertissement écrit", jours: null },
  mise_a_pied_1: { libelle: "Mise à pied sans salaire de 1 à 3 jours", jours: [1, 3] },
  mise_a_pied_2: { libelle: "Mise à pied sans salaire de 4 à 8 jours", jours: [4, 8] },
  licenciement: { libelle: "Licenciement", jours: null },
} as const satisfies Record<string, { libelle: string; jours: readonly [number, number] | null }>;
export type Sanction = keyof typeof SANCTIONS;
export const estSanction = (v: unknown): v is Sanction => typeof v === "string" && Object.hasOwn(SANCTIONS, v);

export const STATUTS = {
  signale: "Faits rapportés",
  demande: "Explications demandées",
  explique: "À décider",
  sanctionne: "Sanction prononcée",
  classe: "Classé sans suite",
  annule: "Sanction annulée",
} as const;
export type Statut = keyof typeof STATUTS;

export const MODES_EXPLICATIONS = { application: "Écrites dans l'application", papier: "Remises par écrit", oral: "Données oralement" } as const;
export type ModeExplications = keyof typeof MODES_EXPLICATIONS;

export const TEXTE_MIN = 10;
export const TEXTE_MAX = 5000;

export const formatNumero = (annee: number) => ({ cle: "dossier_disciplinaire", prefix: `DIS-${annee}-`, padding: 5, periode: String(annee) });

// ------------------------------------------------------------------- délais

/** Le même jour, `n` mois plus tard ou plus tôt ; le 31 devient le dernier jour d'un mois court. */
export function ajouterMois(jour: string, n: number): string {
  const [a, m, j] = jour.split("-").map(Number);
  const dernier = new Date(Date.UTC(a, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + n, Math.min(j, dernier))).toISOString().slice(0, 10);
}

/** `n` jours ouvrables après `jour` : du lundi au samedi, hors jours fériés. */
export function ajouterOuvrables(jour: string, n: number, feries: ReadonlySet<string>): string {
  let courant = jour;
  for (let reste = n; reste > 0; ) {
    courant = ajouterJours(courant, 1);
    if (jourSemaine(courant) !== 7 && !feries.has(courant)) reste -= 1;
  }
  return courant;
}

/** Jours de calendrier d'une mise à pied, bornes incluses. */
export const joursCalendaires = (debut: string, fin: string) => Math.round((Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${debut}T00:00:00Z`)) / 86_400_000) + 1;

/** Au-delà de ce jour, les faits ne se sanctionnent plus. */
export const prescritApres = (connuLe: string) => ajouterMois(connuLe, parametre("disciplinePrescriptionMois"));

/** Fin du délai de réponse, comptée depuis la remise de la demande. Le délai est celui figé à l'envoi. */
export const finReponse = (d: { remiseLe: Date | null; delaiHeures: number | null }): Date | null =>
  d.remiseLe && d.delaiHeures !== null ? new Date(d.remiseLe.getTime() + d.delaiHeures * 3_600_000) : null;

/** Une sanction plus ancienne ne peut plus en appuyer une nouvelle. */
export const antecedentValable = (prononceeLe: string, aujourdhui: string) => ajouterMois(prononceeLe, parametre("disciplineAntecedentMois")) >= aujourdhui;

export interface EtatDossier {
  statut: Statut;
  connuLe: string;
  remiseLe: Date | null;
  delaiHeures: number | null;
}

/** Les explications sont là, ou le délai pour les donner est passé. */
export function peutEtreDecide(d: EtatDossier, maintenant: Date): boolean {
  if (d.statut === "explique") return true;
  const fin = finReponse(d);
  return d.statut === "demande" && fin !== null && fin <= maintenant;
}

export interface Decision {
  sanction: Sanction;
  fauteLourde: boolean;
  debut: string | null;
  fin: string | null;
}

/** Ce qui empêche de prononcer cette sanction, ou `null`. `limite` : dernier jour pour notifier après les explications. */
export function refusSanction(d: EtatDossier, s: Decision, c: { aujourdhui: string; maintenant: Date; limite: string | null; contrat: string }): string | null {
  if (d.statut === "signale") return "Demandez d'abord des explications écrites à la personne : aucune sanction ne se prononce sans elle.";
  if (d.statut !== "demande" && d.statut !== "explique") return "Ce dossier est déjà décidé : les mêmes faits ne se sanctionnent pas deux fois.";
  if (!peutEtreDecide(d, c.maintenant)) return d.remiseLe ? "Le délai de réponse court encore : attendez les explications ou la fin du délai." : "Indiquez d'abord quand la demande d'explications a été remise.";
  if (c.aujourdhui > prescritApres(d.connuLe)) return `Les faits sont connus depuis plus de ${parametre("disciplinePrescriptionMois")} mois : ils ne se sanctionnent plus.`;
  if (c.limite && c.aujourdhui > c.limite) return `Le délai de ${parametre("disciplineSanctionJours")} jours ouvrables après les explications est passé : le dossier se classe sans suite.`;
  const bornes = SANCTIONS[s.sanction].jours;
  if (bornes) {
    if (!s.debut || !s.fin || s.fin < s.debut) return "Indiquez le premier et le dernier jour de la mise à pied.";
    if (s.debut < c.aujourdhui) return "Une mise à pied ne commence pas dans le passé.";
    const n = joursCalendaires(s.debut, s.fin);
    if (n < bornes[0] || n > bornes[1]) return `Cette mise à pied dure de ${bornes[0]} à ${bornes[1]} jours ; la période choisie en compte ${n}.`;
  }
  if (s.sanction === "licenciement" && c.contrat === "cdd" && !s.fauteLourde) return "Un contrat à durée déterminée ne se rompt avant son terme que pour une faute lourde.";
  return null;
}

// -------------------------------------------------------------- qui fait quoi

export interface ActeurDiscipline {
  userId: string;
  /** Sa fiche au Personnel, s'il en a une. */
  employeeId: string | null;
  /** Fiches de ceux qui dépendent de lui, à tous les niveaux. */
  equipe: ReadonlySet<string>;
  consulter: boolean;
  prononcer: boolean;
  /** Délégation écrite : l'avertissement, pour sa seule équipe. */
  avertir: boolean;
}

export interface Rattachement {
  employeeId: string;
  salarieUserId: string | null;
  signaleParUserId: string;
  statut: Statut;
  /** La demande d'explications est partie : la personne sait. */
  demandeeLe: Date | null;
}

/**
 * Qui décide, parmi les comptes qui en ont le droit : la PDG, et elle seule
 * (article 32 du règlement). Le responsable informatique détient tous les
 * droits pour le support, pas pour juger un collègue. Sans compte de PDG, le
 * propriétaire décide, sinon aucun dossier n'aboutirait.
 */
export function quiDecide(comptes: readonly { userId: string; roleCle: string | null; proprietaire: boolean }[]): string[] {
  const pdg = comptes.filter((c) => estRolePdg(c.roleCle));
  return (pdg.length ? pdg : comptes.filter((c) => c.proprietaire)).map((c) => c.userId);
}

/** La personne mise en cause n'a jamais que sa propre place, quels que soient ses droits. */
export const estConcerne = (a: ActeurDiscipline, d: Pick<Rattachement, "employeeId" | "salarieUserId">) =>
  d.employeeId === a.employeeId || (d.salarieUserId !== null && d.salarieUserId === a.userId);

export function voitDossier(a: ActeurDiscipline, d: Rattachement): boolean {
  if (estConcerne(a, d)) return d.demandeeLe !== null;
  return a.consulter || a.prononcer || a.equipe.has(d.employeeId) || d.signaleParUserId === a.userId;
}

export const peutSignaler = (a: ActeurDiscipline, employeeId: string) => employeeId !== a.employeeId && (a.prononcer || a.equipe.has(employeeId));

/** Conduire la procédure : demander les explications, classer. La délégation ne vaut que pour l'équipe. */
export const peutConduire = (a: ActeurDiscipline, d: Pick<Rattachement, "employeeId" | "salarieUserId">) =>
  !estConcerne(a, d) && (a.prononcer || (a.avertir && a.equipe.has(d.employeeId)));

export const sanctionsPermises = (a: ActeurDiscipline, d: Pick<Rattachement, "employeeId" | "salarieUserId">): Sanction[] =>
  !peutConduire(a, d) ? [] : a.prononcer ? (Object.keys(SANCTIONS) as Sanction[]) : ["avertissement"];
