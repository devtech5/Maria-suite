import type { Affectation, LienPlanning, LigneCalculee } from "@/modules/projets/planificateur-regles";

/** Une ligne du planning telle que l'écran la reçoit : dates déjà calculées, tout sérialisable. */
export interface LigneAffichee {
  id: string;
  parentId: string | null;
  numero: string;
  niveau: number;
  phase: boolean;
  titre: string;
  jalon: boolean;
  debut: string;
  fin: string;
  /** Durée calculée, en jours ouvrés. */
  duree: number;
  marge: number;
  critique: boolean;
  avancement: number;
  enRetard: boolean;
  ecartRef: number | null;
  cout: number | null;
  refDebut: string | null;
  refFin: string | null;
  notes: string;
  /** Ce qui a été saisi, à reprendre dans le formulaire. */
  saisie: { duree: number; pasAvant: string | null; debutReel: string | null; finReelle: string | null };
}

export interface MembreChoix {
  id: string;
  nom: string;
}

export function versAffichage(l: LigneCalculee & { ligne: { notes: string | null } }): LigneAffichee {
  const t = l.ligne;
  return {
    id: t.id,
    parentId: t.parentId,
    numero: l.numero,
    niveau: l.niveau,
    phase: l.phase,
    titre: t.titre,
    jalon: t.jalon && !l.phase,
    debut: l.debut,
    fin: l.fin,
    duree: l.duree,
    marge: l.marge,
    critique: l.critique,
    avancement: l.avancement,
    enRetard: l.enRetard,
    ecartRef: l.ecartRef,
    cout: l.cout,
    refDebut: t.refDebut,
    refFin: t.refFin,
    notes: t.notes ?? "",
    saisie: { duree: t.duree, pasAvant: t.pasAvant, debutReel: t.debutReel, finReelle: t.finReelle },
  };
}

/** Lignes visibles quand certaines phases sont repliées. */
export function visibles(lignes: readonly LigneAffichee[], repliees: ReadonlySet<string>): LigneAffichee[] {
  const cachees = new Set<string>();
  return lignes.filter((l) => {
    if (l.parentId !== null && (repliees.has(l.parentId) || cachees.has(l.parentId))) {
      cachees.add(l.id);
      return false;
    }
    return true;
  });
}

export type { Affectation, LienPlanning };
