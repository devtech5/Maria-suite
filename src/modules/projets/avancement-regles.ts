/**
 * Où en est un projet, en un seul pourcentage. Plusieurs écrans le montrent
 * (liste, fiche, tableaux de bord) : ils passent tous par ici, pour ne jamais
 * afficher deux chiffres différents du même chantier.
 */

export const SOURCES_AVANCEMENT = ["termine", "planning", "situation", "journal"] as const;
export type SourceAvancement = (typeof SOURCES_AVANCEMENT)[number];

export const LIBELLE_SOURCE_AVANCEMENT: Record<SourceAvancement, string> = {
  termine: "Projet terminé",
  planning: "D'après le planning",
  situation: "D'après la dernière situation de travaux",
  journal: "D'après le journal de chantier",
};

export interface AvancementProjet {
  /** Pourcentage entier de 0 à 100 ; nul quand rien ne le renseigne, ce qui n'est pas 0 %. */
  taux: number | null;
  source: SourceAvancement | null;
  /** Jour du relevé, de la situation ou de la page de journal. */
  le: string | null;
}

export interface MatiereAvancement {
  statut: string;
  termineLe: string | null;
  planning: { bp: number; le: string } | null;
  situation: { bp: number; le: string } | null;
  journal: { taux: number; le: string } | null;
}

// Arrondi en dessous : 99,9 % n'est pas un projet fini.
const enPourcent = (bp: number) => Math.min(100, Math.max(0, Math.floor(bp / 100)));

/**
 * Du plus précis au plus déclaratif : les tâches relevées du planning, puis le
 * cumul des situations rapporté au marché, puis le pourcentage écrit au
 * journal. Un planning où rien n'est encore relevé laisse parler les autres.
 */
export function avancementProjet(m: MatiereAvancement): AvancementProjet {
  if (m.statut === "termine") return { taux: 100, source: "termine", le: m.termineLe };
  if (m.planning && m.planning.bp > 0) return { taux: enPourcent(m.planning.bp), source: "planning", le: m.planning.le };
  if (m.situation && m.situation.bp > 0) return { taux: enPourcent(m.situation.bp), source: "situation", le: m.situation.le };
  if (m.journal) return { taux: Math.min(100, Math.max(0, m.journal.taux)), source: "journal", le: m.journal.le };
  return { taux: null, source: null, le: null };
}
