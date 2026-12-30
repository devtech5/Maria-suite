/**
 * Évaluation des collaborateurs sur leurs tâches, sans base : quelles tâches
 * comptent, combien pèse chacune, le pourcentage et la note. Importable
 * depuis le navigateur.
 *
 * Demande de la direction (18 décembre 2026) : évaluer chacun sur le travail
 * rendu, à partir des tâches qu'on lui a fixées à l'avance, en pourcentage et
 * en note.
 *
 * Tout est entier : un pourcentage est un entier de 0 à 100, une note se
 * garde en DIXIÈMES de point sur 20 (145 = 14,5 / 20). Aucun flottant n'est
 * stocké ; l'arrondi se fait une fois, au demi-entier le plus proche.
 */

import type { Priorite, Statut } from "./calcul";
import { parametre } from "@/lib/parametres";

/** Poids d'une tâche dans la note : sa priorité. Une urgente compte quatre fois une basse. */
export const POIDS_PRIORITE: Record<Priorite, number> = { basse: 1, normale: 2, haute: 3, urgente: 4 };

/**
 * Crédit d'une tâche, en pourcentage de son poids :
 *   · terminée à l'échéance (ou sans échéance) : 100 ;
 *   · terminée en retard : 75 ;
 *   · non terminée alors que l'échéance est passée : 0.
 */
export const CREDIT_A_TEMPS = 100;
export const creditEnRetard = (): number => parametre("creditRetard");

/** Part de la note des tâches dans la note finale quand la direction donne son appréciation. */
export const partTaches = (): number => parametre("partTaches");
export const partAppreciation = (): number => 100 - partTaches();

export const NOTE_MAX = 200; // 20 / 20, en dixièmes

export interface TacheEvaluee {
  id: string;
  numero: string;
  titre: string;
  priorite: Priorite;
  statut: Statut;
  /** Jour ISO, ou nul. */
  echeance: string | null;
  /** Jour ISO de la fin, dans le fuseau de l'entreprise, ou nul. */
  termineeLe: string | null;
}

export type IssueTache = "a_temps" | "en_retard" | "non_terminee" | "pas_encore_due";

export const LIBELLE_ISSUE: Record<IssueTache, string> = {
  a_temps: "Terminée à temps",
  en_retard: "Terminée en retard",
  non_terminee: "Non terminée",
  pas_encore_due: "Pas encore échue",
};

/**
 * Ce que la tâche a donné au jour `aujourdhui`. Une tâche non terminée dont
 * l'échéance n'est pas passée ne compte pas encore : le collaborateur a
 * encore le temps. Sans échéance, elle compte dès la fin de la période.
 */
export function issueDe(t: TacheEvaluee, aujourdhui: string, finPeriode: string): IssueTache {
  if (t.statut === "terminee") {
    if (!t.echeance || !t.termineeLe || t.termineeLe <= t.echeance) return "a_temps";
    return "en_retard";
  }
  const limite = t.echeance ?? finPeriode;
  return limite >= aujourdhui ? "pas_encore_due" : "non_terminee";
}

export function creditDe(issue: IssueTache): number {
  if (issue === "a_temps") return CREDIT_A_TEMPS;
  if (issue === "en_retard") return creditEnRetard();
  return 0;
}

/** Division entière arrondie au plus proche (les deux opérandes sont positifs). */
function arrondi(numerateur: number, denominateur: number): number {
  return denominateur === 0 ? 0 : Math.floor((2 * numerateur + denominateur) / (2 * denominateur));
}

export interface Bilan {
  /** Tâches qui comptent (hors « pas encore échues »). */
  comptees: number;
  terminees: number;
  aTemps: number;
  enRetard: number;
  nonTerminees: number;
  pasEncoreDues: number;
  /** Somme des poids des tâches comptées. */
  poidsTotal: number;
  /** Part du poids terminée, de 0 à 100 : le pourcentage de réalisation. */
  tauxRealisation: number;
  /** Parmi les terminées, part terminée à temps, de 0 à 100. Nul sans tâche terminée. */
  tauxPonctualite: number | null;
  /** Note des tâches en dixièmes sur 20 (crédit pondéré). Nulle sans tâche comptée. */
  noteTaches: number | null;
}

export function bilanDe(liste: TacheEvaluee[], aujourdhui: string, finPeriode: string): Bilan {
  let poidsTotal = 0;
  let poidsTermine = 0;
  let creditPondere = 0;
  const b = { comptees: 0, terminees: 0, aTemps: 0, enRetard: 0, nonTerminees: 0, pasEncoreDues: 0 };
  for (const t of liste) {
    const issue = issueDe(t, aujourdhui, finPeriode);
    if (issue === "pas_encore_due") {
      b.pasEncoreDues += 1;
      continue;
    }
    const poids = POIDS_PRIORITE[t.priorite];
    b.comptees += 1;
    poidsTotal += poids;
    creditPondere += poids * creditDe(issue);
    if (issue === "non_terminee") b.nonTerminees += 1;
    else {
      b.terminees += 1;
      poidsTermine += poids;
      if (issue === "a_temps") b.aTemps += 1;
      else b.enRetard += 1;
    }
  }
  return {
    ...b,
    poidsTotal,
    tauxRealisation: arrondi(100 * poidsTermine, poidsTotal),
    tauxPonctualite: b.terminees ? arrondi(100 * b.aTemps, b.terminees) : null,
    // crédit pondéré / (poids × 100) × 200 dixièmes
    noteTaches: poidsTotal ? arrondi(2 * creditPondere, poidsTotal) : null,
  };
}

/**
 * Note finale, en dixièmes : 70 % la note des tâches, 30 % l'appréciation de
 * la direction (qualité, attitude, initiative). Sans appréciation, la note
 * des tâches seule ; sans tâche comptée, l'appréciation seule.
 */
export function noteFinale(noteTaches: number | null, appreciation: number | null): number | null {
  if (noteTaches === null) return appreciation;
  if (appreciation === null) return noteTaches;
  return arrondi(partTaches() * noteTaches + partAppreciation() * appreciation, 100);
}

export type Mention = "excellent" | "tres_bien" | "bien" | "passable" | "insuffisant";

export const LIBELLE_MENTION: Record<Mention, string> = {
  excellent: "Excellent",
  tres_bien: "Très bien",
  bien: "Bien",
  passable: "Passable",
  insuffisant: "Insuffisant",
};

export function mentionDe(note: number): Mention {
  if (note >= 160) return "excellent";
  if (note >= 140) return "tres_bien";
  if (note >= 120) return "bien";
  if (note >= 100) return "passable";
  return "insuffisant";
}

export const TON_MENTION: Record<Mention, "valide" | "alerte" | "danger" | "neutre"> = {
  excellent: "valide",
  tres_bien: "valide",
  bien: "neutre",
  passable: "alerte",
  insuffisant: "danger",
};

/** « 14,5 » : une note en dixièmes, virgule française, sans zéro inutile. */
export function formatNote(dixiemes: number | null): string {
  if (dixiemes === null) return "–";
  const entier = Math.floor(dixiemes / 10);
  const reste = dixiemes % 10;
  return reste ? `${entier},${reste}` : `${entier}`;
}

/**
 * Lit une note saisie « 14 », « 14,5 » ou « 14.5 » : dixièmes de 0 à 200, ou
 * `null` si vide. Un texte illisible ou hors de 0-20 rend `undefined`.
 */
export function lireNote(saisie: string): number | null | undefined {
  const s = saisie.trim().replace(",", ".");
  if (s === "") return null;
  const m = /^(\d{1,2})(?:\.(\d))?$/.exec(s);
  if (!m) return undefined;
  const n = Number(m[1]) * 10 + Number(m[2] ?? 0);
  return n <= NOTE_MAX ? n : undefined;
}

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
export function estJour(v: unknown): v is string {
  return typeof v === "string" && JOUR.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
}

export type GenrePeriode = "mois" | "trimestre" | "semestre" | "annee";

export const LIBELLE_GENRE_PERIODE: Record<GenrePeriode, string> = {
  mois: "Mois",
  trimestre: "Trimestre",
  semestre: "Semestre",
  annee: "Année",
};

const deux = (n: number) => String(n).padStart(2, "0");
function dernierJour(annee: number, mois: number): string {
  // mois de 1 à 12 ; le jour 0 du mois suivant est le dernier de celui-ci.
  const d = new Date(Date.UTC(annee, mois, 0));
  return `${annee}-${deux(mois)}-${deux(d.getUTCDate())}`;
}

/** La période civile qui contient `jour` : mois, trimestre, semestre ou année. */
export function periodeDe(genre: GenrePeriode, jour: string): { debut: string; fin: string } {
  const annee = Number(jour.slice(0, 4));
  const mois = Number(jour.slice(5, 7));
  const largeur = { mois: 1, trimestre: 3, semestre: 6, annee: 12 }[genre];
  const premier = Math.floor((mois - 1) / largeur) * largeur + 1;
  const dernier = premier + largeur - 1;
  return { debut: `${annee}-${deux(premier)}-01`, fin: dernierJour(annee, dernier) };
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** « décembre 2026 », « 2e trimestre 2026 », « 1er semestre 2026 », « année 2026 », ou « du 03/11/2026 au 15/12/2026 ». */
export function libellePeriode(debut: string, fin: string): string {
  const annee = debut.slice(0, 4);
  const md = Number(debut.slice(5, 7));
  const memeAnnee = fin.slice(0, 4) === annee;
  if (memeAnnee && debut.endsWith("-01")) {
    for (const genre of ["mois", "trimestre", "semestre", "annee"] as GenrePeriode[]) {
      const p = periodeDe(genre, debut);
      if (p.debut === debut && p.fin === fin) {
        if (genre === "mois") return `${MOIS[md - 1]} ${annee}`;
        if (genre === "trimestre") {
          const n = (md - 1) / 3 + 1;
          return `${n === 1 ? "1er" : `${n}e`} trimestre ${annee}`;
        }
        if (genre === "semestre") return `${md === 1 ? "1er" : "2e"} semestre ${annee}`;
        return `année ${annee}`;
      }
    }
  }
  const fr = (j: string) => j.split("-").reverse().join("/");
  return `du ${fr(debut)} au ${fr(fin)}`;
}
