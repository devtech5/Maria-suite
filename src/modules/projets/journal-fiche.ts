/**
 * Fiche journalière de suivi des travaux : ce que la fiche papier du pôle BTP
 * et immobilier porte en plus de la page du journal. Règles pures, sans base
 * ni React : le navigateur les lit aussi, et les tests les couvrent.
 *
 * Les quantités sont en MILLIÈMES (`lireQuantiteSaisie`), jamais en flottant.
 */
import { lireQuantiteSaisie, type LigneMateriel } from "./journal-regles";

export interface LignePersonnel {
  fonction: string;
  hommes: number;
  femmes: number;
  observation: string | null;
}

/** Engin ou outillage présent sur le chantier : stock et quantité approvisionnée. */
export interface LigneEquipement {
  designation: string;
  stock: number | null;
  approvisionnee: number | null;
  affectation: string | null;
  observation: string | null;
}

export interface LigneTravaux {
  designation: string;
  unite: string | null;
  prevue: number | null;
  executee: number;
  /** Cumul exécuté au soir. Figé à la validation de la page ; avant, il se calcule. */
  cumul?: number;
}

export const ENTETE_FICHE = ["site", "centreExploitation", "executant", "bailleur"] as const;
export const TEXTES_COURTS_FICHE = [...ENTETE_FICHE, "temperature", "vent", "pluie"] as const;
export const TEXTES_LONGS_FICHE = ["controleInterne", "controleExterieur", "observationsEntreprise"] as const;
type ChampTexte = (typeof TEXTES_COURTS_FICHE)[number] | (typeof TEXTES_LONGS_FICHE)[number];

export type FicheJournal = Record<ChampTexte, string | null> & {
  personnel: LignePersonnel[];
  equipements: LigneEquipement[];
  travaux: LigneTravaux[];
};

export const FICHE_VIDE: FicheJournal = {
  site: null,
  centreExploitation: null,
  executant: null,
  bailleur: null,
  temperature: null,
  vent: null,
  pluie: null,
  controleInterne: null,
  controleExterieur: null,
  observationsEntreprise: null,
  personnel: [],
  equipements: [],
  travaux: [],
};

export const LIGNES_FICHE_MAX = 40;

const texte = (v: unknown, max: number): string | null => {
  const t = typeof v === "string" ? v.trim() : "";
  return t ? t.slice(0, max) : null;
};

/** Quantité facultative : vide rend `null`, « 0 » rend 0, l'illisible rend `undefined`. */
function quantiteFacultative(v: unknown): number | null | undefined {
  const t = typeof v === "string" ? v.trim() : "";
  if (!t) return null;
  if (/^0+([.,]0+)?$/.test(t)) return 0;
  return lireQuantiteSaisie(t) ?? undefined;
}

function effectif(v: unknown): number | null {
  const t = typeof v === "string" ? v.trim() : "";
  if (!t) return 0;
  return /^\d{1,4}$/.test(t) ? Number(t) : null;
}

const objets = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((l): l is Record<string, unknown> => Boolean(l) && typeof l === "object") : [];

/**
 * Lit la fiche envoyée par le formulaire (du JSON, nombres en texte tels que
 * saisis). Une ligne sans désignation ni fonction est ignorée, comme une
 * fonction sans personne ni observation ; un nombre illisible est refusé.
 */
export function lireFiche(brut: string): FicheJournal | { erreur: string } {
  let d: Record<string, unknown>;
  try {
    const lu: unknown = JSON.parse(brut);
    if (!lu || typeof lu !== "object" || Array.isArray(lu)) return { erreur: "Fiche illisible." };
    d = lu as Record<string, unknown>;
  } catch {
    return { erreur: "Fiche illisible." };
  }
  const fiche: FicheJournal = { ...FICHE_VIDE, personnel: [], equipements: [], travaux: [] };
  for (const c of TEXTES_COURTS_FICHE) fiche[c] = texte(d[c], 160);
  for (const c of TEXTES_LONGS_FICHE) fiche[c] = texte(d[c], 2000);

  for (const l of objets(d.personnel)) {
    const fonction = texte(l.fonction, 80);
    if (!fonction) continue;
    const hommes = effectif(l.hommes);
    const femmes = effectif(l.femmes);
    if (hommes === null || femmes === null) return { erreur: `« ${fonction} » : un effectif est un nombre entier de personnes.` };
    const observation = texte(l.observation, 200);
    if (hommes + femmes === 0 && !observation) continue;
    fiche.personnel.push({ fonction, hommes, femmes, observation });
  }
  for (const l of objets(d.equipements)) {
    const designation = texte(l.designation, 120);
    if (!designation) continue;
    const stock = quantiteFacultative(l.stock);
    const approvisionnee = quantiteFacultative(l.approvisionnee);
    if (stock === undefined || approvisionnee === undefined) return { erreur: `« ${designation} » : quantité illisible.` };
    fiche.equipements.push({ designation, stock, approvisionnee, affectation: texte(l.affectation, 120), observation: texte(l.observation, 200) });
  }
  for (const l of objets(d.travaux)) {
    const designation = texte(l.designation, 300);
    if (!designation) continue;
    const prevue = quantiteFacultative(l.prevue);
    const executee = quantiteFacultative(l.executee);
    if (prevue === undefined || executee === undefined) return { erreur: `« ${designation} » : quantité illisible.` };
    fiche.travaux.push({ designation, unite: texte(l.unite, 20), prevue, executee: executee ?? 0 });
  }
  if ([fiche.personnel, fiche.equipements, fiche.travaux].some((t) => t.length > LIGNES_FICHE_MAX)) return { erreur: `${LIGNES_FICHE_MAX} lignes au plus par tableau.` };
  return fiche;
}

export const effectifFiche = (personnel: readonly LignePersonnel[]): { hommes: number; femmes: number; total: number } => {
  const hommes = personnel.reduce((s, l) => s + l.hommes, 0);
  const femmes = personnel.reduce((s, l) => s + l.femmes, 0);
  return { hommes, femmes, total: hommes + femmes };
};

/** Un même ouvrage d'un jour à l'autre : même désignation et même unité, casse et espaces mis à part. */
export const cleTravaux = (l: { designation: string; unite: string | null }): string =>
  `${l.designation.trim().replace(/\s+/g, " ").toLocaleLowerCase("fr")}|${(l.unite ?? "").trim().toLocaleLowerCase("fr")}`;

/** Ce qui a été exécuté par ouvrage sur un ensemble de pages. */
export function executeParOuvrage(lignes: readonly LigneTravaux[]): Map<string, number> {
  const par = new Map<string, number>();
  for (const l of lignes) par.set(cleTravaux(l), (par.get(cleTravaux(l)) ?? 0) + l.executee);
  return par;
}

/** Pose sur chaque ligne du jour son cumul : pages antérieures plus ce jour. Un cumul déjà figé reste. */
export function avecCumuls(jour: readonly LigneTravaux[], anterieurs: ReadonlyMap<string, number>): (LigneTravaux & { cumul: number })[] {
  const duJour = executeParOuvrage(jour);
  return jour.map((l) => ({ ...l, cumul: l.cumul ?? (anterieurs.get(cleTravaux(l)) ?? 0) + (duJour.get(cleTravaux(l)) ?? 0) }));
}

/** Avancement en % entier, arrondi vers le bas : 100 % ne s'affiche qu'une fois la quantité prévue atteinte. */
export function avancementTravaux(cumul: number, prevue: number | null): number | null {
  return prevue ? Math.floor((cumul * 100) / prevue) : null;
}

/**
 * Une page réécrite hors ligne ne connaît ni l'état, ni l'affectation, ni
 * l'observation des matériaux : on les reprend de la page en base, pour la
 * même désignation et le même mouvement.
 */
export function conserverDetails(nouveaux: readonly LigneMateriel[], anciens: readonly LigneMateriel[]): LigneMateriel[] {
  return nouveaux.map((n) => {
    const a = anciens.find((x) => x.sens === n.sens && x.designation === n.designation);
    return a ? { ...n, etat: a.etat ?? null, affectation: a.affectation ?? null, observation: a.observation ?? null } : n;
  });
}

/**
 * Point de départ d'une page neuve : l'en-tête et les fonctions de la
 * dernière fiche du chantier, et ses ouvrages non achevés. Aucun chiffre du
 * jour n'est repris : un effectif recopié sans y penser serait faux.
 */
export function ficheDeDepart(precedente: FicheJournal | null, executantParDefaut: string | null): FicheJournal {
  if (!precedente) return { ...FICHE_VIDE, executant: executantParDefaut };
  return {
    ...FICHE_VIDE,
    ...Object.fromEntries(ENTETE_FICHE.map((c) => [c, precedente[c]])),
    personnel: precedente.personnel.map((l) => ({ fonction: l.fonction, hommes: 0, femmes: 0, observation: null })),
    travaux: precedente.travaux
      .filter((l) => l.prevue !== null && (l.cumul ?? 0) < l.prevue)
      .map((l) => ({ designation: l.designation, unite: l.unite, prevue: l.prevue, executee: 0 })),
  };
}
