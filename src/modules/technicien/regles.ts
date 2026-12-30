/**
 * Espace du technicien BTP : les règles, sans base ni React.
 *
 * Né du « Plan de travail d'un technicien BTP » de la direction (29 décembre
 * 2026) : études en quinze jours, planification en sept jours, exécution,
 * réception ; matériel de protection et de contrôle ; rapports journaliers et
 * hebdomadaires ; contrôles de qualité et de sécurité.
 *
 * Les fiches JOURNALIÈRES restent `projets/journal*` : le rapport de la
 * semaine les additionne, il ne se recopie pas. Le planning des tâches n'est
 * pas ici non plus : cette fiche dit ce qui doit être prêt, pas quand chaque
 * tâche s'exécute.
 */
import { ajouterJours } from "@/modules/taches/rapports-regles";
import { cleTravaux, effectifFiche, type FicheJournal } from "@/modules/projets/journal-fiche";
import { afficherQuantite, type LigneMateriel } from "@/modules/projets/journal-regles";
import { parametre } from "@/lib/parametres";

const dans = <T extends string>(liste: readonly T[], v: unknown): v is T => typeof v === "string" && (liste as readonly string[]).includes(v);

// -------------------------------------------------------------- préparation

export const PHASES = ["etudes", "planification", "execution", "reception"] as const;
export type Phase = (typeof PHASES)[number];
export const LIBELLE_PHASE: Record<Phase, string> = {
  etudes: "Études du chantier",
  planification: "Préparation et planification",
  execution: "Exécution et suivi",
  reception: "Réception des ouvrages",
};
/** Les deux premières phases ont une durée : quinze jours, puis sept. */
export const joursEtudes = (): number => parametre("etudeJours");
export const joursPlanification = (): number => parametre("planificationJours");

/** Les étapes du plan de travail papier. La clé est enregistrée : on peut changer le libellé, pas la clé. */
export const ETAPES: readonly { cle: string; phase: Phase; libelle: string }[] = [
  { cle: "plans", phase: "etudes", libelle: "Lire et analyser les plans d'exécution" },
  { cle: "faisabilite", phase: "etudes", libelle: "Évaluer la faisabilité et les contraintes du site" },
  { cle: "metre", phase: "etudes", libelle: "Établir le métré" },
  { cle: "dqe", phase: "etudes", libelle: "Établir le DQE" },
  { cle: "debourse", phase: "etudes", libelle: "Calculer le déboursé sec" },
  { cle: "taches", phase: "planification", libelle: "Décomposer l'ouvrage en tâches élémentaires" },
  { cle: "consultation", phase: "planification", libelle: "Consulter fournisseurs et sous-traitants" },
  { cle: "planning", phase: "planification", libelle: "Établir le planning d'exécution" },
  { cle: "commandes", phase: "planification", libelle: "Passer les commandes de fournitures" },
  { cle: "installation", phase: "planification", libelle: "Préparer l'installation de chantier" },
  { cle: "consignes", phase: "planification", libelle: "Donner les consignes d'organisation aux équipes" },
  { cle: "implantation", phase: "execution", libelle: "Assister à l'implantation des ouvrages" },
  { cle: "coordination", phase: "execution", libelle: "Coordonner les corps d'état" },
  { cle: "gros_oeuvre", phase: "execution", libelle: "Contrôler le gros œuvre" },
  { cle: "reseaux", phase: "execution", libelle: "Contrôler les réseaux" },
  { cle: "finitions", phase: "execution", libelle: "Contrôler les finitions" },
  { cle: "conformite", phase: "reception", libelle: "Vérifier la conformité aux plans" },
  { cle: "receptionner", phase: "reception", libelle: "Réceptionner les ouvrages" },
  { cle: "levee", phase: "reception", libelle: "Faire lever les réserves" },
];

/** Une étape cochée du plan : absente du tableau tant qu'elle n'est pas faite. */
export interface EtapeFaite {
  cle: string;
  faiteLe: string;
  par: string;
}

export const AVIS = ["favorable", "sous_conditions", "defavorable"] as const;
export type Avis = (typeof AVIS)[number];
export const LIBELLE_AVIS: Record<Avis, string> = { favorable: "Faisable", sous_conditions: "Faisable sous conditions", defavorable: "Non faisable en l'état" };
export const estAvis = (v: unknown): v is Avis => dans(AVIS, v);

export const MATERIEL: readonly { cle: string; famille: "protection" | "controle"; libelle: string }[] = [
  { cle: "casques", famille: "protection", libelle: "Casques" },
  { cle: "chaussures", famille: "protection", libelle: "Chaussures de sécurité" },
  { cle: "gilets", famille: "protection", libelle: "Gilets haute visibilité" },
  { cle: "gants", famille: "protection", libelle: "Gants" },
  { cle: "lunettes", famille: "protection", libelle: "Lunettes et masques" },
  { cle: "harnais", famille: "protection", libelle: "Harnais pour travail en hauteur" },
  { cle: "secours", famille: "protection", libelle: "Trousse de premiers secours" },
  { cle: "metres", famille: "controle", libelle: "Mètre et décamètre" },
  { cle: "niveaux", famille: "controle", libelle: "Niveau à bulle ou laser" },
  { cle: "cordeau", famille: "controle", libelle: "Cordeau, fil à plomb, équerre" },
  { cle: "topographie", famille: "controle", libelle: "Appareil topographique" },
  { cle: "beton", famille: "controle", libelle: "Cône et éprouvettes à béton" },
  { cle: "cahier", famille: "controle", libelle: "Cahier de chantier et fiches de rapport" },
];
export const LIBELLE_FAMILLE = { protection: "Équipements de protection", controle: "Matériel de contrôle" } as const;

export type EtatMateriel = "present" | "manquant" | "sans_objet";
export const LIBELLE_ETAT_MATERIEL: Record<EtatMateriel, string> = { present: "Sur place", manquant: "Manque", sans_objet: "Sans objet" };
export const estEtatMateriel = (v: unknown): v is EtatMateriel => dans(["present", "manquant", "sans_objet"], v);

/** Dernier jour de chaque phase datée, le premier jour comptant pour un. */
export const echeances = (debut: string): Record<"etudes" | "planification", string> => ({
  etudes: ajouterJours(debut, joursEtudes() - 1),
  planification: ajouterJours(debut, joursEtudes() + joursPlanification() - 1),
});

const deLaPhase = (phase: Phase) => ETAPES.filter((e) => e.phase === phase);

export function avancementPhase(phase: Phase, faites: readonly EtapeFaite[]): { faites: number; total: number; complete: boolean } {
  const siennes = deLaPhase(phase);
  const n = siennes.filter((e) => faites.some((f) => f.cle === e.cle)).length;
  return { faites: n, total: siennes.length, complete: n === siennes.length };
}

/** La phase datée en retard à ce jour, la première d'abord. */
export function phaseEnRetard(debut: string, faites: readonly EtapeFaite[], aujourdhui: string): "etudes" | "planification" | null {
  const e = echeances(debut);
  for (const phase of ["etudes", "planification"] as const) if (aujourdhui > e[phase] && !avancementPhase(phase, faites).complete) return phase;
  return null;
}

/** Ce qui empêche de déclarer le chantier prêt à démarrer. */
export function manquesAuDemarrage(p: { etapes: readonly EtapeFaite[]; avis: Avis | null; materiel: Readonly<Record<string, EtatMateriel>> }): string[] {
  const manques: string[] = [];
  if (!p.avis) manques.push("l'avis de faisabilité");
  if (p.avis === "defavorable") manques.push("un avis de faisabilité favorable");
  for (const phase of ["etudes", "planification"] as const) {
    const a = avancementPhase(phase, p.etapes);
    if (!a.complete) manques.push(`${a.total - a.faites} étape${a.total - a.faites > 1 ? "s" : ""} de « ${LIBELLE_PHASE[phase]} »`);
  }
  const protections = MATERIEL.filter((m) => m.famille === "protection" && (p.materiel[m.cle] ?? "manquant") === "manquant");
  if (protections.length) manques.push(`les protections : ${protections.map((m) => m.libelle.toLocaleLowerCase("fr")).join(", ")}`);
  return manques;
}

// ------------------------------------------------------ rapport de la semaine

/** Une fiche journalière, telle que le rapport la lit. */
export interface FicheDuJour {
  jour: string;
  arretIntemperies: boolean;
  effectifOuvriers: number;
  effectifEncadrement: number;
  effectifSousTraitants: number;
  avancement: number | null;
  incidents: string | null;
  materiels: readonly LigneMateriel[];
  fiche: FicheJournal | null;
}

export interface ChiffresHebdo {
  joursTenus: number;
  /** Du lundi au samedi, jusqu'au jour du calcul : sans aucune fiche. */
  joursSansFiche: string[];
  joursIntemperies: number;
  /** Somme des effectifs présents chaque jour. */
  journeesHomme: number;
  effectifMax: number;
  avancement: number | null;
  /** Quantités en millièmes. `cumul` : exécuté depuis le début du chantier. */
  travaux: { designation: string; unite: string | null; prevue: number | null; semaine: number; cumul: number }[];
  approvisionnements: string[];
  incidents: { jour: string; texte: string }[];
  controles: number;
  nonConformites: number;
  reservesOuvertes: number;
  reservesLevees: number;
}

const effectifDe = (f: FicheDuJour): number => (f.fiche?.personnel.length ? effectifFiche(f.fiche.personnel).total : f.effectifOuvriers + f.effectifEncadrement + f.effectifSousTraitants);

/**
 * Additionne les fiches journalières d'une semaine. Le même jour peut porter
 * les deux fiches, suivi et journal : les ouvriers n'y sont pas deux fois, on
 * garde l'effectif le plus élevé.
 */
export function chiffresDesFiches(
  lundi: string,
  aujourdhui: string,
  fiches: readonly FicheDuJour[],
  anterieurs: ReadonlyMap<string, number>,
): Omit<ChiffresHebdo, "controles" | "nonConformites" | "reservesOuvertes" | "reservesLevees"> {
  const parJour = [...fiches].sort((a, b) => a.jour.localeCompare(b.jour));
  const jours = new Set(parJour.map((f) => f.jour));
  const effectifs = [...jours].map((j) => Math.max(...parJour.filter((f) => f.jour === j).map(effectifDe)));
  const attendus = [0, 1, 2, 3, 4, 5].map((n) => ajouterJours(lundi, n)).filter((j) => j <= aujourdhui);

  const travaux = new Map<string, ChiffresHebdo["travaux"][number]>();
  for (const l of parJour.flatMap((f) => f.fiche?.travaux ?? [])) {
    const cle = cleTravaux(l);
    const t = travaux.get(cle) ?? { designation: l.designation, unite: l.unite, prevue: null, semaine: 0, cumul: anterieurs.get(cle) ?? 0 };
    t.semaine += l.executee;
    t.cumul += l.executee;
    t.prevue = l.prevue ?? t.prevue;
    travaux.set(cle, t);
  }
  const livraisons = new Map<string, { quantite: number; designation: string; unite: string }>();
  for (const m of parJour.flatMap((f) => f.materiels)) {
    if (m.sens !== "livre") continue;
    const cle = `${m.designation.trim().toLocaleLowerCase("fr")}|${m.unite}`;
    livraisons.set(cle, { designation: m.designation, unite: m.unite, quantite: (livraisons.get(cle)?.quantite ?? 0) + m.quantite });
  }
  return {
    joursTenus: jours.size,
    joursSansFiche: attendus.filter((j) => !jours.has(j)),
    joursIntemperies: new Set(parJour.filter((f) => f.arretIntemperies).map((f) => f.jour)).size,
    journeesHomme: effectifs.reduce((s, n) => s + n, 0),
    effectifMax: Math.max(0, ...effectifs),
    avancement: parJour.reduce<number | null>((a, f) => f.avancement ?? a, null),
    travaux: [...travaux.values()],
    approvisionnements: [...livraisons.values()].map((l) => `${l.designation} : ${afficherQuantite(l.quantite)} ${l.unite}`.trim()),
    incidents: parJour.flatMap((f) => (f.incidents ? [{ jour: f.jour, texte: f.incidents }] : [])),
  };
}

export type StatutHebdo = "brouillon" | "transmis" | "vu";
export const LIBELLE_STATUT_HEBDO: Record<StatutHebdo, string> = { brouillon: "Brouillon", transmis: "Transmis", vu: "Vu" };

// ----------------------------------------------------------------- contrôles

export const NATURES_CONTROLE = ["qualite", "securite", "reception"] as const;
export type NatureControle = (typeof NATURES_CONTROLE)[number];
export const LIBELLE_NATURE: Record<NatureControle, string> = { qualite: "Contrôle qualité", securite: "Contrôle sécurité", reception: "Réception d'ouvrage" };
export const estNature = (v: unknown): v is NatureControle => dans(NATURES_CONTROLE, v);

export const POINTS_CONTROLE: Record<NatureControle, readonly string[]> = {
  qualite: ["Conformité aux plans d'exécution", "Implantation et niveaux", "Coffrage et ferraillage", "Dosage et mise en œuvre du béton", "Maçonnerie : aplomb et alignement", "Réseaux : pentes, étanchéité, essais", "Finitions"],
  securite: ["Port des équipements de protection", "Échafaudages et garde-corps", "Fouilles blindées et signalées", "Installations électriques provisoires", "Engins et levage", "Balisage et accès au chantier", "Propreté et circulation", "Premiers secours et extincteurs"],
  reception: ["Ouvrage conforme au marché", "Dimensions et niveaux vérifiés", "Essais et mises en service", "Finitions et nettoyage", "Plans de récolement remis", "Repli du chantier"],
};

export type ResultatPoint = "conforme" | "non_conforme" | "sans_objet";
export const LIBELLE_RESULTAT: Record<ResultatPoint, string> = { conforme: "Conforme", non_conforme: "Non conforme", sans_objet: "Sans objet" };
export const estResultat = (v: unknown): v is ResultatPoint => dans(["conforme", "non_conforme", "sans_objet"], v);

export interface PointControle {
  libelle: string;
  resultat: ResultatPoint;
  observation: string | null;
}

export const nonConformes = (points: readonly PointControle[]): PointControle[] => points.filter((p) => p.resultat === "non_conforme");

/** Ce qui empêche d'enregistrer un contrôle ; nul s'il est complet. */
export function refusPoints(nature: NatureControle, points: readonly PointControle[]): string | null {
  if (points.length !== POINTS_CONTROLE[nature].length) return "Répondez à chaque point du contrôle.";
  if (points.every((p) => p.resultat === "sans_objet")) return "Contrôlez au moins un point.";
  const muet = nonConformes(points).find((p) => !p.observation);
  return muet ? `« ${muet.libelle} » : dites ce qui n'est pas conforme, cela devient une réserve à lever.` : null;
}

/** La conclusion imprimée au bas du procès-verbal. */
export function conclusion(nature: NatureControle, points: readonly PointControle[]): string {
  const n = nonConformes(points).length;
  const reserves = `${n} réserve${n > 1 ? "s" : ""}`;
  if (nature === "reception") return n ? `Réception avec ${reserves}` : "Réception sans réserve";
  return n ? `Non conforme : ${reserves}` : "Conforme";
}

export const reserveEnRetard = (r: { leveeLe: string | null; echeance: string | null }, aujourdhui: string): boolean => r.leveeLe === null && r.echeance !== null && r.echeance < aujourdhui;

