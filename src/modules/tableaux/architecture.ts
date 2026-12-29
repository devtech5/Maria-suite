/**
 * Ce que suit l'architecte d'intérieur en plus de la vue des projets : les
 * lots de finition et les avis rendus sur ses plans. Calcul pur.
 */

import { estLot, LOTS, type Lot } from "@/modules/projets/dqe-regles";
import type { Avis, Mention, Piece, Statut } from "@/modules/transmissions/regles";

/** Les lots de finition, dans l'ordre du chantier, et les mots qui les désignent dans un titre libre. */
const MOTIFS_FINITION = {
  plomberie: /plomb|sanitaire/,
  electricite: /electri|luminaire|eclairage/,
  menuiserie: /menuiser|\bportes?\b|placard|agencement|mobilier/,
  faux_plafonds: /plafond|staff|\bba ?13\b|platre/,
  enduits: /enduit|ravalement/,
  revetements: /carrel|revetement|faience|parquet|marbre/,
  peinture: /peintur/,
} as const satisfies Partial<Record<Lot, RegExp>>;

export type LotFinition = keyof typeof MOTIFS_FINITION;
export const LOTS_FINITION = Object.keys(MOTIFS_FINITION) as LotFinition[];

/** Le lot de finition d'un travail : celui de son poste au DQE, sinon ce que dit son titre ; nul pour le reste. */
export function lotDeFinition(lot: string | null, titre: string): LotFinition | null {
  if (lot && estLot(lot)) return (LOTS_FINITION as Lot[]).includes(lot) ? (lot as LotFinition) : null;
  const mots = titre.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  return LOTS_FINITION.find((l) => MOTIFS_FINITION[l].test(mots)) ?? null;
}

export interface TravailFinition {
  projetId: string;
  projet: string;
  lot: string | null;
  titre: string;
  /** Avancement en % entier. */
  avancement: number;
  /** Durée au planning ; 1 pour un lot relevé en réunion de chantier. */
  poids: number;
}

export interface AvancementLot {
  lot: LotFinition;
  libelle: string;
  taux: number;
  /** Du moins avancé au plus avancé. */
  projets: { id: string; nom: string; taux: number }[];
}

const moyenne = (l: readonly { avancement: number; poids: number }[]): number => {
  const poids = l.reduce((s, x) => s + x.poids, 0);
  // Vers le bas : 100 % ne s'affiche que si tout est terminé.
  return poids > 0 ? Math.floor(l.reduce((s, x) => s + x.avancement * x.poids, 0) / poids) : 0;
};

/** L'avancement par lot de finition : pesé par la durée dans un projet, puis chaque projet compte autant. */
export function avancementFinitions(travaux: readonly TravailFinition[]): AvancementLot[] {
  return LOTS_FINITION.flatMap((lot) => {
    const duLot = travaux.filter((t) => lotDeFinition(t.lot, t.titre) === lot);
    if (duLot.length === 0) return [];
    const projets = [...new Set(duLot.map((t) => t.projetId))]
      .map((id) => {
        const siens = duLot.filter((t) => t.projetId === id);
        return { id, nom: siens[0].projet, taux: moyenne(siens) };
      })
      .sort((x, y) => x.taux - y.taux || x.nom.localeCompare(y.nom, "fr"));
    return [{ lot, libelle: LOTS[lot], taux: moyenne(projets.map((p) => ({ avancement: p.taux, poids: 1 }))), projets }];
  });
}

/** Les mentions qui appellent un retour : le reste s'envoie pour information ou exécution. */
const MENTIONS_A_AVIS: readonly Mention[] = ["avis", "visa", "signature"];

export interface BordereauPlans {
  statut: Statut;
  mention: string;
  avis: string | null;
  pieces: readonly Pick<Piece, "avis">[];
}

/** Vrai si ce bordereau attend ou a reçu un avis. */
export const appelleAvis = (t: BordereauPlans): boolean =>
  t.statut !== "annulee" && (t.avis !== null || t.pieces.some((p) => p.avis !== null) || (MENTIONS_A_AVIS as readonly string[]).includes(t.mention));

export interface BilanPlans {
  aTransmettre: number;
  enAttente: number;
  favorables: number;
  observations: number;
  refuses: number;
  total: number;
}

/** Les pièces par avis : celui de la pièce, sinon l'avis d'ensemble du bordereau. */
export function bilanPlans(bordereaux: readonly BordereauPlans[]): BilanPlans {
  const b: BilanPlans = { aTransmettre: 0, enAttente: 0, favorables: 0, observations: 0, refuses: 0, total: 0 };
  for (const t of bordereaux.filter(appelleAvis)) {
    for (const p of t.pieces) {
      const avis = (p.avis ?? t.avis) as Avis | null;
      // Bordereau clos sans qu'aucun avis ait été noté : ni favorable, ni en attente.
      if (avis === null && t.statut === "traitee") continue;
      b.total++;
      if (avis === "refuse") b.refuses++;
      else if (avis === "vise_observations") b.observations++;
      else if (avis !== null) b.favorables++;
      else if (t.statut === "a_transmettre") b.aTransmettre++;
      else b.enAttente++;
    }
  }
  return b;
}
