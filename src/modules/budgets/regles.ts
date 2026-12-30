import { FAMILLES_CHARGE, familleDuCompte } from "@/modules/tresorerie/charges";
import { parametre } from "@/lib/parametres";

/**
 * Budgets des départements : postes, circuit de validation et suivi. Règles
 * pures, sans base ni React : l'écran et l'action font le même calcul.
 */

// -------------------------------------------------------------- postes

/** Les familles de charges de la trésorerie, sans la paie ni ce qui ne se décide pas dans un département. */
const POSTES_DE_CHARGE = ["fournitures", "marchandises", "energie", "transport", "loyers", "entretien", "assurances", "telecom", "honoraires", "services", "impots"] as const;
export type PosteBudget = (typeof POSTES_DE_CHARGE)[number] | "equipements" | "autres";

export const POSTES_BUDGET = {
  ...(Object.fromEntries(POSTES_DE_CHARGE.map((p) => [p, FAMILLES_CHARGE[p].libelle])) as Record<(typeof POSTES_DE_CHARGE)[number], string>),
  equipements: "Équipements et matériel durable",
  autres: "Autres dépenses",
} satisfies Record<PosteBudget, string>;
export const ORDRE_POSTES_BUDGET = Object.keys(POSTES_BUDGET) as PosteBudget[];
export const posteBudgetConnu = (cle: string): cle is PosteBudget => Object.hasOwn(POSTES_BUDGET, cle);

/** Poste d'un compte SYSCOHADA : classe 2, un équipement ; classe 6, sa famille de charges. */
export function posteBudgetDuCompte(compte: string | null): PosteBudget {
  if (compte?.startsWith("2")) return "equipements";
  const famille = compte ? familleDuCompte(compte) : null;
  return famille && posteBudgetConnu(famille) ? famille : "autres";
}

// -------------------------------------------------------------- lignes

export interface LigneBudget {
  poste: PosteBudget;
  libelle: string;
  /** Prévu sur l'exercice, en francs entiers TTC. */
  montant: number;
  justification: string | null;
}

export const LIGNES_MAX = 100;

/** Relit les lignes reçues du navigateur ; lève sur la première qui ne tient pas. */
export function lireLignesBudget(brut: unknown): LigneBudget[] {
  if (!Array.isArray(brut)) throw new Error("Lignes illisibles.");
  if (brut.length > LIGNES_MAX) throw new Error(`${LIGNES_MAX} lignes au plus.`);
  return brut.map((l: Partial<Record<keyof LigneBudget, unknown>> | null, i) => {
    const libelle = typeof l?.libelle === "string" ? l.libelle.trim().slice(0, 160) : "";
    const poste = typeof l?.poste === "string" ? l.poste : "";
    const justification = typeof l?.justification === "string" ? l.justification.trim().slice(0, 500) : "";
    if (!posteBudgetConnu(poste)) throw new Error(`Ligne ${i + 1} : choisissez le poste.`);
    if (libelle.length < 2) throw new Error(`Ligne ${i + 1} : décrivez la dépense prévue.`);
    if (typeof l?.montant !== "number" || !Number.isSafeInteger(l.montant) || l.montant <= 0) throw new Error(`Ligne ${i + 1} : un montant en chiffres.`);
    return { poste, libelle, montant: l.montant, justification: justification || null };
  });
}

export const totalLignes = (lignes: readonly { montant: number }[]): number => lignes.reduce((s, l) => s + l.montant, 0);

// ------------------------------------------------------------- circuit

export type StatutBudget = "brouillon" | "soumis" | "valide_direction" | "valide" | "a_corriger" | "rejete";
export const STATUTS_BUDGET: Record<StatutBudget, string> = {
  brouillon: "Brouillon",
  soumis: "Chez la direction",
  valide_direction: "Chez la comptabilité",
  valide: "Validé",
  a_corriger: "À corriger",
  rejete: "Rejeté",
};

export type ActionBudget = "soumettre" | "valider_direction" | "valider_comptabilite" | "renvoyer" | "rejeter" | "rouvrir";
export const ACTIONS_BUDGET: Record<ActionBudget, string> = {
  soumettre: "Soumis à la direction",
  valider_direction: "Validé par la direction",
  valider_comptabilite: "Validé par la comptabilité",
  renvoyer: "Renvoyé pour correction",
  rejeter: "Rejeté",
  rouvrir: "Rouvert pour révision",
};
export const actionConnue = (a: string): a is ActionBudget => Object.hasOwn(ACTIONS_BUDGET, a);
/** Ces gestes s'expliquent toujours au département. */
export const MOTIF_OBLIGATOIRE: ReadonlySet<ActionBudget> = new Set(["renvoyer", "rejeter", "rouvrir"]);

const SUITE: Record<ActionBudget, StatutBudget> = {
  soumettre: "soumis",
  valider_direction: "valide_direction",
  valider_comptabilite: "valide",
  renvoyer: "a_corriger",
  rejeter: "rejete",
  rouvrir: "a_corriger",
};
export const statutApres = (action: ActionBudget): StatutBudget => SUITE[action];

export interface ActeurBudget {
  userId: string;
  estProprietaire: boolean;
  /** Département de sa fiche au Personnel. */
  serviceId: string | null;
  preparer: boolean;
  direction: boolean;
  comptabilite: boolean;
}

export interface BudgetExamine {
  serviceId: string;
  statut: StatutBudget;
  numero: string | null;
  soumisParUserId: string | null;
  directionParUserId: string | null;
}

/** La direction et la comptabilité voient tous les budgets ; chacun, ceux de son département. */
export const voitTousLesBudgets = (a: ActeurBudget): boolean => a.estProprietaire || a.direction || a.comptabilite;
export const voitBudget = (a: ActeurBudget, serviceId: string): boolean => voitTousLesBudgets(a) || a.serviceId === serviceId;
export const preparePour = (a: ActeurBudget, serviceId: string): boolean => a.preparer && voitBudget(a, serviceId);

/**
 * Ce que la personne peut faire du budget. Trois regards différents : qui a
 * soumis ne valide pas, qui a validé pour la direction ne valide pas pour la
 * comptabilité. Le propriétaire seul passe outre.
 */
export function gestesBudget(b: BudgetExamine, a: ActeurBudget): { modifier: boolean; supprimer: boolean; actions: ActionBudget[] } {
  const modifier = (b.statut === "brouillon" || b.statut === "a_corriger") && preparePour(a, b.serviceId);
  const autre = (...ids: (string | null)[]) => a.estProprietaire || !ids.includes(a.userId);
  const actions: ActionBudget[] = [];
  if (modifier) actions.push("soumettre");
  if (b.statut === "soumis" && a.direction && autre(b.soumisParUserId)) actions.push("valider_direction", "renvoyer", "rejeter");
  if (b.statut === "valide_direction" && a.comptabilite && autre(b.soumisParUserId, b.directionParUserId)) actions.push("valider_comptabilite", "renvoyer", "rejeter");
  if (b.statut === "valide" && a.direction) actions.push("rouvrir");
  return { modifier, supprimer: modifier && b.numero === null, actions };
}

// --------------------------------------------------------------- suivi

export const SOURCES_DEPENSE = {
  bon_caisse: "Bon de caisse",
  depense: "Dépense",
  avance_justifiee: "Avance justifiée",
  facture_fournisseur: "Facture fournisseur",
} as const;
export type SourceDepense = keyof typeof SOURCES_DEPENSE;
export const sourceDepenseConnue = (s: string): s is SourceDepense => Object.hasOwn(SOURCES_DEPENSE, s);

export interface SuiviPoste {
  poste: PosteBudget;
  prevu: number;
  realise: number;
  /** Négatif : le poste est dépassé. */
  reste: number;
}

/** Part consommée, en pour cent entier ; nulle sans prévision. */
export const tauxConsomme = (prevu: number, realise: number): number | null => (prevu > 0 ? Math.round((realise * 100) / prevu) : null);

/** Au-delà, le poste demande de l'attention avant d'être dépassé. */
export const seuilAlerte = (): number => parametre("alerteBudget");
export type EtatConsommation = "normal" | "alerte" | "depasse";
export function etatConsommation(prevu: number, realise: number): EtatConsommation {
  if (realise > prevu) return "depasse";
  return realise * 100 >= prevu * seuilAlerte() && realise > 0 ? "alerte" : "normal";
}

/** Prévu et réalisé, poste par poste ; une dépense sur un poste non prévu y figure aussi. */
export function suivreBudget(lignes: readonly { poste: PosteBudget; montant: number }[], depenses: readonly { poste: PosteBudget; montant: number }[]): SuiviPoste[] {
  const somme = (liste: readonly { poste: PosteBudget; montant: number }[], poste: PosteBudget) => totalLignes(liste.filter((l) => l.poste === poste));
  return ORDRE_POSTES_BUDGET.map((poste) => {
    const prevu = somme(lignes, poste);
    const realise = somme(depenses, poste);
    return { poste, prevu, realise, reste: prevu - realise };
  }).filter((p) => p.prevu > 0 || p.realise > 0);
}

// ----------------------------------------------------------- exercices

/** Dès octobre, on prépare l'année suivante : c'est elle qui s'ouvre d'abord. */
export function exerciceParDefaut(aujourdhui: string): number {
  const annee = Number(aujourdhui.slice(0, 4));
  return Number(aujourdhui.slice(5, 7)) >= 10 ? annee + 1 : annee;
}

export function exercicesProposes(aujourdhui: string): number[] {
  const annee = Number(aujourdhui.slice(0, 4));
  return [annee - 1, annee, annee + 1];
}

/** L'exercice demandé dans l'adresse, s'il est proposé. */
export function exerciceChoisi(brut: unknown, aujourdhui: string): number {
  return exercicesProposes(aujourdhui).find((a) => String(a) === brut) ?? exerciceParDefaut(aujourdhui);
}
