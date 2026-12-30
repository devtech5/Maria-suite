/**
 * Organigramme : l'arbre hiérarchique des collaborateurs en poste, tiré du
 * supérieur direct de chaque fiche (`employees.superieur_id`). Règles pures,
 * sans base.
 *
 * Est à la racine qui n'a pas de supérieur, ou dont le supérieur n'est plus
 * en poste. Une chaîne qui boucle (interdite à l'enregistrement, mais une
 * donnée ancienne peut en porter une) est rompue au premier collaborateur
 * déjà placé : personne n'apparaît deux fois, personne ne disparaît.
 */

export interface PersonneOrganigramme {
  id: string;
  nom: string;
  poste: string;
  service: string | null;
  superieurId: string | null;
}

export interface Noeud<T extends PersonneOrganigramme = PersonneOrganigramme> {
  personne: T;
  enfants: Noeud<T>[];
  /** Nombre de collaborateurs sous lui, à tous les niveaux. */
  equipe: number;
}

const parNom = <T extends PersonneOrganigramme>(a: Noeud<T>, b: Noeud<T>) =>
  b.equipe - a.equipe || a.personne.nom.localeCompare(b.personne.nom, "fr");

export function construireArbre<T extends PersonneOrganigramme>(personnes: readonly T[]): Noeud<T>[] {
  const parId = new Map(personnes.map((p) => [p.id, p]));
  const enfantsDe = new Map<string, T[]>();
  const racines: T[] = [];
  for (const p of personnes) {
    if (p.superieurId && p.superieurId !== p.id && parId.has(p.superieurId)) {
      const liste = enfantsDe.get(p.superieurId) ?? [];
      liste.push(p);
      enfantsDe.set(p.superieurId, liste);
    } else {
      racines.push(p);
    }
  }

  const places = new Set<string>();
  const batir = (p: T): Noeud<T> => {
    places.add(p.id);
    const enfants = (enfantsDe.get(p.id) ?? []).filter((e) => !places.has(e.id)).map(batir).sort(parNom);
    return { personne: p, enfants, equipe: enfants.reduce((s, e) => s + 1 + e.equipe, 0) };
  };

  const arbre = racines.map(batir);
  // Ceux qu'une boucle a laissés hors de l'arbre remontent à la racine.
  for (const p of personnes) if (!places.has(p.id)) arbre.push(batir(p));
  return arbre.sort(parNom);
}

/**
 * Sépare la tête de l'organigramme, reliée à l'organe au-dessus du dirigeant,
 * de ceux qui n'ont ni supérieur ni équipe : leur fiche est à compléter, et
 * les dessiner sous l'Assemblée des associés dirait qu'ils en dépendent.
 * Tant que personne n'a d'équipe, l'arbre reste tel quel.
 */
export function separerIsoles<T extends PersonneOrganigramme>(arbre: readonly Noeud<T>[]): { tetes: Noeud<T>[]; isoles: Noeud<T>[] } {
  const tetes = arbre.filter((n) => n.equipe > 0);
  return tetes.length === 0 ? { tetes: [...arbre], isoles: [] } : { tetes, isoles: arbre.filter((n) => n.equipe === 0) };
}

/** Profondeur de l'arbre : 1 pour une seule rangée. */
export function profondeur(arbre: readonly Noeud[]): number {
  return arbre.reduce((max, n) => Math.max(max, 1 + profondeur(n.enfants)), 0);
}
