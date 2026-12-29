import { ajouterJours, lundiDe } from "@/modules/taches/vues";

/**
 * Planificateur de projet, façon MS Project : les règles, sans base ni React.
 *
 * Un planning est un arbre de lignes (phases, tâches, jalons) reliées par des
 * dépendances. Les dates ne se saisissent pas, elles se CALCULENT : une durée
 * en jours ouvrés, des liens, et au besoin un « pas avant le ». Le calcul est
 * celui du chemin critique (CPM) : passage avant (au plus tôt), passage
 * arrière (au plus tard), marge = l'écart des deux.
 *
 * Tout se compte en RANGS de jours ouvrés, entiers : le rang 0 est le premier
 * jour ouvré du projet. Une tâche de 3 jours posée au rang 2 occupe les rangs
 * 2, 3 et 4, et sa fin vaut 5 (exclue). Un jalon a une durée nulle.
 */

export const TYPES_LIEN = ["fd", "dd", "ff", "df"] as const;
export type TypeLien = (typeof TYPES_LIEN)[number];

export const LIBELLE_LIEN: Record<TypeLien, string> = {
  fd: "Fin à début",
  dd: "Début à début",
  ff: "Fin à fin",
  df: "Début à fin",
};

export const DUREE_MAX = 3_650;
export const DECALAGE_MAX = 730;
export const LIGNES_MAX = 2_000;
export const PROFONDEUR_MAX = 8;
export const CHARGE_MAX = 1_000;

export const estTypeLien = (v: unknown): v is TypeLien => TYPES_LIEN.includes(v as TypeLien);

export const estJour = (v: unknown): v is string => {
  if (typeof v !== "string" || !/^(19|20|21)\d\d-\d\d-\d\d$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

// ---------------------------------------------------------------- calendrier

/** Jours travaillés : 1 = lundi … 7 = dimanche. Le BTP travaille le samedi. */
export const JOURS_OUVRES_DEFAUT = [1, 2, 3, 4, 5, 6];

/** « 1,2,3 » en base : rend une liste triée, sans doublon, ou null si illisible ou vide. */
export function lireJoursOuvres(texte: string): number[] | null {
  const jours = [...new Set(texte.split(",").map(Number))].sort((a, b) => a - b);
  return jours.length > 0 && jours.every((j) => Number.isInteger(j) && j >= 1 && j <= 7) ? jours : null;
}

const jourIso = (jour: string) => new Date(`${jour}T00:00:00Z`).getUTCDay() || 7;

/**
 * Le calendrier du projet : passe d'une date à son rang de jour ouvré et
 * retour. Il s'étend à la demande, dans les deux sens.
 */
export class Calendrier {
  private readonly ouvres: Set<number>;
  private readonly apres: string[] = [];
  private readonly avant: string[] = [];
  private readonly rangs = new Map<string, number>();

  constructor(
    origine: string,
    joursOuvres: readonly number[],
    private readonly feries: ReadonlySet<string> = new Set(),
  ) {
    this.ouvres = new Set(joursOuvres);
    if (this.ouvres.size === 0) throw new Error("Un calendrier a au moins un jour travaillé par semaine.");
    let j = origine;
    while (!this.estOuvre(j)) j = ajouterJours(j, 1);
    this.apres.push(j);
    this.rangs.set(j, 0);
  }

  estOuvre(jour: string): boolean {
    return this.ouvres.has(jourIso(jour)) && !this.feries.has(jour);
  }

  /** Date du jour ouvré de ce rang. */
  jour(rang: number): string {
    if (rang >= 0) {
      while (this.apres.length <= rang) {
        let j = ajouterJours(this.apres.at(-1)!, 1);
        while (!this.estOuvre(j)) j = ajouterJours(j, 1);
        this.rangs.set(j, this.apres.length);
        this.apres.push(j);
      }
      return this.apres[rang];
    }
    while (this.avant.length < -rang) {
      let j = ajouterJours(this.avant.at(-1) ?? this.apres[0], -1);
      while (!this.estOuvre(j)) j = ajouterJours(j, -1);
      this.avant.push(j);
      this.rangs.set(j, -this.avant.length);
    }
    return this.avant[-rang - 1];
  }

  /** Rang du jour s'il est ouvré, sinon du jour ouvré suivant. */
  rangDebut(jour: string): number {
    let j = jour;
    while (!this.estOuvre(j)) j = ajouterJours(j, 1);
    while (this.apres.at(-1)! < j) this.jour(this.apres.length);
    while (this.jour(-this.avant.length) > j) this.jour(-this.avant.length - 1);
    return this.rangs.get(j)!;
  }

  /** Rang du jour s'il est ouvré, sinon du jour ouvré précédent. */
  rangFin(jour: string): number {
    let j = jour;
    while (!this.estOuvre(j)) j = ajouterJours(j, -1);
    return this.rangDebut(j);
  }
}

// -------------------------------------------------------------------- arbre

export interface LignePlanning {
  id: string;
  parentId: string | null;
  /** Ordre parmi les sœurs. */
  rang: number;
  titre: string;
  jalon: boolean;
  /** Jours ouvrés, 1 au moins ; ignorée d'un jalon et d'une phase. */
  duree: number;
  /** « Pas avant le » : la tâche ne commence jamais plus tôt. */
  pasAvant: string | null;
  /** Pourcentage entier, 0 à 100. */
  avancement: number;
  debutReel: string | null;
  finReelle: string | null;
  /** Coût prévu en francs ; pondère la courbe d'avancement. */
  cout: number | null;
  /** Planning de référence, figé à une date donnée. */
  refDebut: string | null;
  refFin: string | null;
}

export interface LienPlanning {
  predecesseurId: string;
  successeurId: string;
  type: TypeLien;
  /** Jours ouvrés ; négatif : avance (chevauchement). */
  decalage: number;
}

export interface LigneRangee<T extends LignePlanning = LignePlanning> {
  ligne: T;
  /** Numéro hiérarchique : 1, 1.1, 1.2, 2… */
  numero: string;
  niveau: number;
  phase: boolean;
}

/** Range les lignes dans l'ordre d'affichage (l'arbre déplié) et les numérote. */
export function rangerArbre<T extends LignePlanning>(lignes: readonly T[]): LigneRangee<T>[] {
  const connues = new Set(lignes.map((l) => l.id));
  const enfants = new Map<string | null, T[]>();
  for (const l of lignes) {
    // Une ligne dont la phase a disparu remonte à la racine plutôt que de se perdre.
    const cle = l.parentId !== null && connues.has(l.parentId) ? l.parentId : null;
    const soeurs = enfants.get(cle);
    if (soeurs) soeurs.push(l);
    else enfants.set(cle, [l]);
  }
  for (const s of enfants.values()) s.sort((a, b) => a.rang - b.rang || (a.id < b.id ? -1 : 1));
  const sortie: LigneRangee<T>[] = [];
  const descendre = (parent: string | null, prefixe: string, niveau: number) => {
    (enfants.get(parent) ?? []).forEach((l, i) => {
      const numero = `${prefixe}${i + 1}`;
      sortie.push({ ligne: l, numero, niveau, phase: enfants.has(l.id) });
      descendre(l.id, `${numero}.`, niveau + 1);
    });
  };
  descendre(null, "", 0);
  return sortie;
}

/** La ligne et tout ce qu'elle contient. */
export function brancheDe(id: string, lignes: readonly { id: string; parentId: string | null }[]): Set<string> {
  const branche = new Set([id]);
  let taille = 0;
  while (taille !== branche.size) {
    taille = branche.size;
    for (const l of lignes) if (l.parentId !== null && branche.has(l.parentId)) branche.add(l.id);
  }
  return branche;
}

/** Les tâches prises dans une boucle de dépendances, dans l'ordre du calcul sinon. */
function ordonner(ids: readonly string[], liens: readonly LienPlanning[]): { ordre: string[]; boucle: string[] } {
  const attente = new Map(ids.map((id) => [id, 0]));
  const suivants = new Map<string, string[]>();
  for (const l of liens) {
    if (!attente.has(l.predecesseurId) || !attente.has(l.successeurId)) continue;
    attente.set(l.successeurId, attente.get(l.successeurId)! + 1);
    const s = suivants.get(l.predecesseurId);
    if (s) s.push(l.successeurId);
    else suivants.set(l.predecesseurId, [l.successeurId]);
  }
  const ordre = ids.filter((id) => attente.get(id) === 0);
  for (let i = 0; i < ordre.length; i++) {
    for (const s of suivants.get(ordre[i]) ?? []) {
      const n = attente.get(s)! - 1;
      attente.set(s, n);
      if (n === 0) ordre.push(s);
    }
  }
  const faits = new Set(ordre);
  return { ordre, boucle: ids.filter((id) => !faits.has(id)) };
}

/** Vrai si ces dépendances tournent en rond : A attend B qui attend A. */
export function faitUneBoucle(liens: readonly LienPlanning[]): boolean {
  const ids = [...new Set(liens.flatMap((l) => [l.predecesseurId, l.successeurId]))];
  return ordonner(ids, liens).boucle.length > 0;
}

// ------------------------------------------------------------------- calcul

export interface LigneCalculee<T extends LignePlanning = LignePlanning> extends LigneRangee<T> {
  debut: string;
  fin: string;
  /** Rangs de jours ouvrés, fin exclue. */
  es: number;
  ef: number;
  /** Jours ouvrés ; pour une phase, de son premier à son dernier jour. */
  duree: number;
  /** Jours de retard possibles sans repousser la fin du projet. */
  marge: number;
  critique: boolean;
  avancement: number;
  cout: number | null;
  /** Fin prévue passée, et pas terminée. */
  enRetard: boolean;
  /** Jours ouvrés d'écart à la référence : positif, plus tard que prévu. */
  ecartRef: number | null;
}

export interface PlanningCalcule<T extends LignePlanning = LignePlanning> {
  lignes: LigneCalculee<T>[];
  debut: string | null;
  fin: string | null;
  /** Durée du projet en jours ouvrés. */
  duree: number;
  avancement: number;
}

/** Part entière la plus proche ; la pondération ne sert qu'à un pourcentage. */
const moyenne = (parts: { poids: number; valeur: number }[]): number => {
  const total = parts.reduce((s, p) => s + p.poids, 0);
  if (total === 0) return parts.length === 0 ? 0 : Math.floor(parts.reduce((s, p) => s + p.valeur, 0) / parts.length);
  // Arrondi vers le bas : 100 % n'est affiché que quand tout est fini.
  return Math.floor(parts.reduce((s, p) => s + p.poids * p.valeur, 0) / total);
};

export function calculerPlanning<T extends LignePlanning>(
  lignes: readonly T[],
  liens: readonly LienPlanning[],
  calendrier: Calendrier,
  aujourdhui: string,
): PlanningCalcule<T> {
  const rangees = rangerArbre(lignes);
  const taches = rangees.filter((r) => !r.phase);
  const parId = new Map(taches.map((r) => [r.ligne.id, r.ligne]));
  const utiles = liens.filter((l) => parId.has(l.predecesseurId) && parId.has(l.successeurId));
  const { ordre, boucle } = ordonner([...parId.keys()], utiles);
  if (boucle.length > 0) {
    throw new Error(`Des tâches s'attendent en rond : ${boucle.slice(0, 4).map((id) => parId.get(id)!.titre).join(", ")}.`);
  }
  const entrants = new Map<string, LienPlanning[]>();
  const sortants = new Map<string, LienPlanning[]>();
  for (const l of utiles) {
    entrants.set(l.successeurId, [...(entrants.get(l.successeurId) ?? []), l]);
    sortants.set(l.predecesseurId, [...(sortants.get(l.predecesseurId) ?? []), l]);
  }

  // Passage avant : au plus tôt. Une date réelle l'emporte sur le calcul.
  const es = new Map<string, number>();
  const ef = new Map<string, number>();
  for (const id of ordre) {
    const t = parId.get(id)!;
    const d = t.jalon ? 0 : t.duree;
    let debut = t.pasAvant ? Math.max(0, calendrier.rangDebut(t.pasAvant)) : 0;
    for (const l of entrants.get(id) ?? []) {
      const pe = es.get(l.predecesseurId)!;
      const pf = ef.get(l.predecesseurId)!;
      const borne = l.type === "fd" ? pf : l.type === "dd" ? pe : l.type === "ff" ? pf - d : pe - d;
      debut = Math.max(debut, borne + l.decalage);
    }
    if (t.debutReel) debut = calendrier.rangDebut(t.debutReel);
    let fin = debut + d;
    if (t.finReelle) {
      if (t.jalon) {
        // Atteint au soir quand des tâches y mènent, au matin quand il ouvre le projet.
        fin = calendrier.rangFin(t.finReelle) + (entrants.has(id) ? 1 : 0);
        debut = fin;
      } else {
        fin = calendrier.rangFin(t.finReelle) + 1;
        if (!t.debutReel) debut = Math.min(debut, fin - 1);
        fin = Math.max(fin, debut + 1);
      }
    }
    es.set(id, debut);
    ef.set(id, fin);
  }
  const finProjet = ordre.length ? Math.max(...ordre.map((id) => ef.get(id)!)) : 0;
  const debutProjet = ordre.length ? Math.min(...ordre.map((id) => es.get(id)!)) : 0;

  // Passage arrière : au plus tard sans repousser la fin du projet.
  const lf = new Map<string, number>();
  for (const id of [...ordre].reverse()) {
    const d = ef.get(id)! - es.get(id)!;
    let tard = finProjet;
    for (const l of sortants.get(id) ?? []) {
      const sf = lf.get(l.successeurId)!;
      const sd = sf - (ef.get(l.successeurId)! - es.get(l.successeurId)!);
      const borne = l.type === "fd" ? sd : l.type === "dd" ? sd + d : l.type === "ff" ? sf : sf + d;
      tard = Math.min(tard, borne - l.decalage);
    }
    lf.set(id, tard);
  }

  const calculees = new Map<string, LigneCalculee<T>>();
  for (const r of taches) {
    const t = r.ligne;
    const debut = es.get(t.id)!;
    const fin = ef.get(t.id)!;
    // Un jalon amené par ses prédécesseurs tombe le soir du dernier jour, pas le lendemain.
    const pousse = t.jalon && !t.finReelle && !t.debutReel && fin > 0 && entrants.has(t.id) && !(t.pasAvant && calendrier.rangDebut(t.pasAvant) === fin);
    const jourJalon = calendrier.jour(pousse ? fin - 1 : fin);
    const dateDebut = t.debutReel && !t.jalon ? t.debutReel : t.jalon ? (t.finReelle ?? jourJalon) : calendrier.jour(debut);
    const dateFin = t.finReelle ?? (t.jalon ? jourJalon : calendrier.jour(fin - 1));
    const marge = lf.get(t.id)! - fin;
    const finie = t.avancement === 100;
    calculees.set(t.id, {
      ...r,
      debut: dateDebut,
      fin: dateFin,
      es: debut,
      ef: fin,
      duree: fin - debut,
      marge,
      critique: marge <= 0 && !finie,
      avancement: t.avancement,
      cout: t.cout,
      enRetard: !finie && dateFin < aujourdhui,
      ecartRef: t.refFin ? calendrier.rangFin(dateFin) - calendrier.rangFin(t.refFin) : null,
    });
  }

  // Les phases résument leurs tâches ; de la plus profonde à la racine.
  const enfants = new Map<string, LigneCalculee<T>[]>();
  for (const r of [...rangees].reverse()) {
    if (r.phase) {
      const c = enfants.get(r.ligne.id) ?? [];
      const debut = Math.min(...c.map((x) => x.es));
      const fin = Math.max(...c.map((x) => x.ef));
      const dateFin = c.reduce((m, x) => (x.fin > m ? x.fin : m), c[0].fin);
      const couts = c.filter((x) => x.cout !== null);
      calculees.set(r.ligne.id, {
        ...r,
        debut: c.reduce((m, x) => (x.debut < m ? x.debut : m), c[0].debut),
        fin: dateFin,
        es: debut,
        ef: fin,
        duree: fin - debut,
        marge: Math.min(...c.map((x) => x.marge)),
        critique: c.some((x) => x.critique),
        avancement: moyenne(feuilles(c, enfants).map((x) => ({ poids: x.duree, valeur: x.avancement }))),
        cout: couts.length ? couts.reduce((s, x) => s + x.cout!, 0) : null,
        enRetard: c.some((x) => x.enRetard),
        ecartRef: r.ligne.refFin ? calendrier.rangFin(dateFin) - calendrier.rangFin(r.ligne.refFin) : null,
      });
    }
    const p = r.ligne.parentId;
    if (p !== null) enfants.set(p, [...(enfants.get(p) ?? []), calculees.get(r.ligne.id)!]);
  }

  const sortie = rangees.map((r) => calculees.get(r.ligne.id)!);
  const seules = sortie.filter((l) => !l.phase);
  const { poids } = ponderation(seules);
  return {
    lignes: sortie,
    debut: seules.length ? seules.reduce((m, x) => (x.debut < m ? x.debut : m), seules[0].debut) : null,
    fin: seules.length ? seules.reduce((m, x) => (x.fin > m ? x.fin : m), seules[0].fin) : null,
    duree: finProjet - debutProjet,
    avancement: moyenne(seules.map((x) => ({ poids: poids(x), valeur: x.avancement }))),
  };
}

function feuilles<T extends LignePlanning>(lignes: LigneCalculee<T>[], enfants: Map<string, LigneCalculee<T>[]>): LigneCalculee<T>[] {
  return lignes.flatMap((l) => (l.phase ? feuilles(enfants.get(l.ligne.id) ?? [], enfants) : [l]));
}

/**
 * Ce que pèse une tâche dans l'avancement du projet : son coût prévu quand
 * toutes les tâches en ont un, sinon sa durée. Mêler les deux fausserait tout.
 */
export function ponderation(taches: readonly LigneCalculee[]): { par: "cout" | "duree"; poids: (l: LigneCalculee) => number } {
  const datees = taches.filter((t) => !t.ligne.jalon);
  const parCout = datees.length > 0 && datees.every((t) => t.cout !== null) && datees.some((t) => t.cout! > 0);
  return parCout ? { par: "cout", poids: (l) => l.cout ?? 0 } : { par: "duree", poids: (l) => l.duree };
}

// ------------------------------------------------------- courbe d'avancement

export interface PointCourbe {
  jour: string;
  /** Avancement en points de base. Réel nul : pas encore relevé, ou à venir. */
  prevu: number;
  reel: number | null;
}

/** Part prévue faite au soir du jour donné, en points de base, lissée sur la durée de chaque tâche. */
export function prevuAu(planning: PlanningCalcule, calendrier: Calendrier, jour: string): number {
  const taches = planning.lignes.filter((l) => !l.phase && !l.ligne.jalon);
  const { poids } = ponderation(taches);
  const total = taches.reduce((s, t) => s + poids(t), 0);
  if (total === 0) return 0;
  // La référence si elle existe : on compare le réel à ce qui avait été promis.
  const fait = taches.reduce((s, t) => {
    const debut = calendrier.rangDebut(t.ligne.refDebut ?? t.debut);
    const fin = Math.max(debut, calendrier.rangFin(t.ligne.refFin ?? t.fin)) + 1;
    const passes = Math.min(fin, calendrier.rangFin(jour) + 1) - debut;
    return s + (passes <= 0 ? 0 : (poids(t) * passes) / (fin - debut));
  }, 0);
  return Math.min(10_000, Math.round((fait * 10_000) / total));
}

/** Une valeur par semaine (le dimanche au soir), du début à la fin, prévue et relevée. */
export function courbeAvancement(
  planning: PlanningCalcule,
  calendrier: Calendrier,
  releves: readonly { jour: string; avancementBp: number }[],
  aujourdhui: string,
): PointCourbe[] {
  if (!planning.debut || !planning.fin) return [];
  const dates = planning.lignes.flatMap((l) => [l.debut, l.fin, l.ligne.refDebut, l.ligne.refFin]).filter((d): d is string => d !== null);
  const debut = lundiDe(dates.reduce((a, b) => (a < b ? a : b)));
  const fin = dates.reduce((a, b) => (a > b ? a : b));
  const ordonnes = [...releves].sort((a, b) => (a.jour < b.jour ? -1 : 1));
  const points: PointCourbe[] = [{ jour: debut, prevu: 0, reel: ordonnes.length > 0 && debut <= aujourdhui ? 0 : null }];
  for (let lundi = debut; lundi <= fin; lundi = ajouterJours(lundi, 7)) {
    const jour = ajouterJours(lundi, 6);
    const dernier = ordonnes.filter((r) => r.jour <= jour).at(-1);
    points.push({
      jour,
      prevu: prevuAu(planning, calendrier, jour),
      // La semaine en cours porte le dernier relevé ; les suivantes, rien.
      reel: lundi > aujourdhui || ordonnes.length === 0 ? null : (dernier?.avancementBp ?? 0),
    });
  }
  return points;
}

// ------------------------------------------------------------------- charge

export interface Affectation {
  ligneId: string;
  /** Membre de l'équipe du projet, ou nom libre (équipe, engin, prestataire). */
  membreId: string | null;
  nom: string;
  /** Part de son temps, en % : 100 = à plein temps, 300 = trois ouvriers. */
  charge: number;
}

export interface ChargeRessource {
  cle: string;
  nom: string;
  taches: number;
  /** Jours de travail prévus, en centièmes (50 % sur 3 jours = 150). */
  joursCentiemes: number;
  /** Par semaine : la plus forte charge d'un jour, en %. */
  semaines: Map<string, number>;
  /** Ce qu'elle peut donner : 100 % pour une personne ; pour une équipe, son plus gros effectif sur une tâche. */
  capacite: number;
  /** Jours où elle est prise au-delà de sa capacité. */
  joursSurcharge: number;
}

export const cleRessource = (a: Pick<Affectation, "membreId" | "nom">) => a.membreId ?? `nom:${a.nom.trim().toLowerCase()}`;

/** Charge de chacun, jour par jour puis par semaine ; les tâches finies ne comptent plus. */
export function chargeParRessource(planning: PlanningCalcule, affectations: readonly Affectation[], calendrier: Calendrier): ChargeRessource[] {
  const lignes = new Map(planning.lignes.filter((l) => !l.phase).map((l) => [l.ligne.id, l]));
  const parCle = new Map<string, { nom: string; capacite: number; taches: Set<string>; jours: Map<number, number> }>();
  for (const a of affectations) {
    const l = lignes.get(a.ligneId);
    if (!l || l.ligne.jalon || l.avancement === 100) continue;
    const cle = cleRessource(a);
    const r = parCle.get(cle) ?? { nom: a.nom, capacite: 100, taches: new Set<string>(), jours: new Map<number, number>() };
    r.taches.add(a.ligneId);
    if (a.membreId === null) r.capacite = Math.max(r.capacite, a.charge);
    for (let j = l.es; j < l.ef; j++) r.jours.set(j, (r.jours.get(j) ?? 0) + a.charge);
    parCle.set(cle, r);
  }
  return [...parCle.entries()]
    .map(([cle, r]) => {
      const semaines = new Map<string, number>();
      let joursCentiemes = 0;
      let joursSurcharge = 0;
      for (const [rang, charge] of r.jours) {
        const lundi = lundiDe(calendrier.jour(rang));
        semaines.set(lundi, Math.max(semaines.get(lundi) ?? 0, charge));
        joursCentiemes += charge;
        if (charge > r.capacite) joursSurcharge++;
      }
      return { cle, nom: r.nom, taches: r.taches.size, joursCentiemes, semaines, capacite: r.capacite, joursSurcharge };
    })
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

// ------------------------------------------------------------------- saisie

export interface SaisieLigne {
  titre: string;
  jalon: boolean;
  duree: number;
  pasAvant: string | null;
  cout: number | null;
  notes: string;
}

export function refusLigne(s: SaisieLigne): string | null {
  const titre = s.titre.trim();
  if (titre.length < 2 || titre.length > 200) return "Donnez un nom à la ligne, de 2 à 200 caractères.";
  if (!s.jalon && (!Number.isInteger(s.duree) || s.duree < 1 || s.duree > DUREE_MAX)) return `Durée : un nombre entier de jours ouvrés, de 1 à ${DUREE_MAX}.`;
  if (s.pasAvant !== null && !estJour(s.pasAvant)) return "« Pas avant le » : une date valide.";
  if (s.cout !== null && (!Number.isSafeInteger(s.cout) || s.cout < 0)) return "Coût prévu : un montant en francs entiers.";
  if (s.notes.length > 2_000) return "Notes : 2 000 caractères au plus.";
  return null;
}

export interface SaisieAvancement {
  avancement: number;
  debutReel: string | null;
  finReelle: string | null;
}

/**
 * Complète un avancement saisi : une tâche entamée a un début réel, une tâche
 * à 100 % une fin réelle. À défaut de date donnée, le début est celui prévu
 * s'il est passé, et la fin est aujourd'hui.
 */
export function completerAvancement(s: SaisieAvancement, debutPrevu: string, aujourdhui: string): SaisieAvancement {
  if (!Number.isInteger(s.avancement) || s.avancement < 0 || s.avancement > 100) throw new Error("L'avancement est un pourcentage entier, de 0 à 100.");
  for (const d of [s.debutReel, s.finReelle]) {
    if (d === null) continue;
    if (!estJour(d)) throw new Error("Donnez des dates réelles valides.");
    if (d > aujourdhui) throw new Error("Une date réelle ne peut pas être à venir.");
  }
  if (s.finReelle && s.avancement !== 100) throw new Error("Une tâche qui a une fin réelle est à 100 %.");
  if (s.avancement === 0) return { avancement: 0, debutReel: s.debutReel, finReelle: null };
  const fin = s.avancement === 100 ? (s.finReelle ?? aujourdhui) : null;
  const plafond = fin ?? aujourdhui;
  const debut = s.debutReel ?? (debutPrevu < plafond ? debutPrevu : plafond);
  if (fin && debut > fin) throw new Error("La fin réelle précède le début réel.");
  return { avancement: s.avancement, debutReel: debut, finReelle: fin };
}

/** Écrit un lien à la manière de MS Project : « 3 », « 3DD », « 3FD+2j ». */
export function ecrireLien(numero: string, type: TypeLien, decalage: number): string {
  const signe = decalage === 0 ? "" : `${decalage > 0 ? "+" : "−"}${Math.abs(decalage)}j`;
  return type === "fd" && decalage === 0 ? numero : `${numero}${type.toUpperCase()}${signe}`;
}
