/**
 * Budget du chantier par poste du DQE : règles pures, sans base.
 *
 * Le budget d'un poste est son DÉBOURSÉ SEC (quantité × déboursé unitaire) :
 * ce que le poste doit coûter, pas ce qu'il rapporte. Chaque dépense du
 * projet se rattache, ou non, à un poste ; ce qui est engagé (dépense
 * approuvée ou payée), hors taxes, se compare au budget du poste.
 *
 * États : « sous contrôle » sous 80 % du budget, « à surveiller » de 80 à
 * 100 %, « dépassement » au-delà ; « sans budget » pour un poste dont le
 * déboursé n'est pas saisi.
 */

import type { PosteChiffre } from "./dqe-regles";
import { parametre } from "@/lib/parametres";

const DIX_MILLE = BigInt(10_000);
const DEUX = BigInt(2);

/** Seuil, en points de base de consommation, où un poste passe « à surveiller ». */
export const seuilSurveillanceBp = (): number => parametre("surveillanceBudgetProjet") * 100;

export type EtatPoste = "sous_controle" | "a_surveiller" | "depassement" | "sans_budget";

export const LIBELLE_ETAT_POSTE: Record<EtatPoste, string> = {
  sous_controle: "Sous contrôle",
  a_surveiller: "À surveiller",
  depassement: "Dépassement",
  sans_budget: "Sans budget",
};

/** Montant HT d'une dépense saisie TTC, arrondi au franc comme en base (`round`). */
export function montantHt(ttc: number, tauxTvaBp: number): number {
  if (tauxTvaBp === 0) return ttc;
  const n = BigInt(ttc) * DIX_MILLE * DEUX;
  const d = (DIX_MILLE + BigInt(tauxTvaBp)) * DEUX;
  return Number((n + d / DEUX) / d);
}

export interface DepenseSuivie {
  id: string;
  posteId: string | null;
  statut: "demandee" | "approuvee" | "payee" | "rejetee" | "annulee";
  /** TTC, en francs. */
  montant: number;
  tauxTva: number;
}

export interface SuiviPoste {
  posteId: string;
  numero: string;
  designation: string;
  /** Déboursé sec du poste : son budget de coût. */
  budget: number;
  /** Vente HT du poste. */
  vente: number;
  engage: number;
  paye: number;
  enAttente: number;
  /** Budget − engagé ; négatif en dépassement. */
  reste: number;
  /** Consommation en points de base ; null sans budget. */
  consommationBp: number | null;
  etat: EtatPoste;
}

export interface SuiviBudgetChantier {
  postes: SuiviPoste[];
  /** Ce qui est engagé sans poste : à rattacher pour que le suivi soit juste. */
  horsDqe: { engage: number; paye: number; enAttente: number; nombre: number };
  totaux: { budget: number; vente: number; engage: number; paye: number; reste: number; consommationBp: number | null };
  alertes: { depassements: number; aSurveiller: number };
}

function consommation(engage: number, budget: number): number | null {
  if (budget <= 0) return null;
  return Number((BigInt(engage) * DIX_MILLE) / BigInt(budget));
}

export function etatPoste(engage: number, budget: number): EtatPoste {
  if (budget <= 0) return engage > 0 ? "depassement" : "sans_budget";
  const c = consommation(engage, budget)!;
  if (engage > budget) return "depassement";
  if (c >= seuilSurveillanceBp()) return "a_surveiller";
  return "sous_controle";
}

/** Rapproche les postes chiffrés du DQE et les dépenses du projet. */
export function suivreBudget(postes: readonly PosteChiffre[], depenses: readonly DepenseSuivie[]): SuiviBudgetChantier {
  const parPoste = new Map<string, { engage: number; paye: number; enAttente: number }>();
  const horsDqe = { engage: 0, paye: 0, enAttente: 0, nombre: 0 };
  const connus = new Set(postes.map((p) => p.id));
  for (const d of depenses) {
    if (d.statut === "rejetee" || d.statut === "annulee") continue;
    const ht = montantHt(d.montant, d.tauxTva);
    const cible = d.posteId && connus.has(d.posteId) ? (parPoste.get(d.posteId) ?? { engage: 0, paye: 0, enAttente: 0 }) : null;
    const somme = cible ?? horsDqe;
    if (d.statut === "demandee") somme.enAttente += ht;
    else somme.engage += ht;
    if (d.statut === "payee") somme.paye += ht;
    if (cible) parPoste.set(d.posteId!, cible);
    else horsDqe.nombre += 1;
  }
  const suivis: SuiviPoste[] = postes.map((p) => {
    const s = parPoste.get(p.id) ?? { engage: 0, paye: 0, enAttente: 0 };
    return {
      posteId: p.id,
      numero: p.numero,
      designation: p.designation,
      budget: p.debourse,
      vente: p.montant,
      ...s,
      reste: p.debourse - s.engage,
      consommationBp: consommation(s.engage, p.debourse),
      etat: etatPoste(s.engage, p.debourse),
    };
  });
  const budget = suivis.reduce((t, p) => t + p.budget, 0);
  const engage = suivis.reduce((t, p) => t + p.engage, 0);
  return {
    postes: suivis,
    horsDqe,
    totaux: {
      budget,
      vente: suivis.reduce((t, p) => t + p.vente, 0),
      engage,
      paye: suivis.reduce((t, p) => t + p.paye, 0),
      reste: budget - engage,
      consommationBp: consommation(engage, budget),
    },
    alertes: {
      depassements: suivis.filter((p) => p.etat === "depassement").length,
      aSurveiller: suivis.filter((p) => p.etat === "a_surveiller").length,
    },
  };
}

export interface DonneesTableau {
  /** Montant du marché HT : conditions du marché, sinon total du DQE, sinon prix de vente. */
  marcheHt: number | null;
  /** Avancement de la dernière situation, en points de base. */
  avancementBp: number | null;
  /** Cumul HT des travaux situés. */
  situeHt: number;
  /** Facturé HT, encaissé TTC. */
  factureHt: number;
  encaisseTtc: number;
  /** Payé TTC sur le projet : ce qui est sorti de la caisse ou de la banque. */
  payeTtc: number;
  /** Budget TTC du projet, s'il est fixé. */
  budgetProjet: number | null;
  engageTtc: number;
}

export interface Alerte {
  ton: "danger" | "alerte";
  texte: string;
}

/** Alertes du chantier, de la plus grave à la moins grave. */
export function alertesChantier(d: DonneesTableau, s: SuiviBudgetChantier): Alerte[] {
  const a: Alerte[] = [];
  if (d.budgetProjet !== null && d.engageTtc > d.budgetProjet) a.push({ ton: "danger", texte: "Le budget du projet est dépassé." });
  if (s.alertes.depassements > 0) a.push({ ton: "danger", texte: `${s.alertes.depassements} poste${s.alertes.depassements > 1 ? "s" : ""} du DQE en dépassement.` });
  if (d.encaisseTtc < d.payeTtc) a.push({ ton: "alerte", texte: "Le chantier a plus payé qu'encaissé : trésorerie négative." });
  if (s.alertes.aSurveiller > 0) a.push({ ton: "alerte", texte: `${s.alertes.aSurveiller} poste${s.alertes.aSurveiller > 1 ? "s" : ""} à surveiller (80 % du budget consommés).` });
  if (s.horsDqe.nombre > 0 && s.postes.length > 0)
    a.push({ ton: "alerte", texte: `${s.horsDqe.nombre} dépense${s.horsDqe.nombre > 1 ? "s" : ""} sans poste du DQE : rattachez-les pour un suivi juste.` });
  if (d.marcheHt !== null && d.avancementBp !== null && d.marcheHt > 0) {
    // Ce qui est engagé doit suivre l'avancement : un coût qui court devant les travaux annonce un dépassement.
    const budget = s.totaux.budget;
    if (budget > 0) {
      const consomme = s.totaux.consommationBp ?? 0;
      if (consomme - d.avancementBp > 1_500) a.push({ ton: "alerte", texte: "Les coûts engagés avancent plus vite que les travaux situés." });
    }
  }
  return a;
}

/** Arrondi d'un ratio en points de base pour l'affichage d'une barre (0 à 100 %). */
export function largeurBarre(consommationBp: number | null): number {
  if (consommationBp === null) return 0;
  return Math.max(0, Math.min(100, Math.trunc(consommationBp / 100)));
}
