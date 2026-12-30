/**
 * Bon de commande interne : règles pures.
 *
 * Le personnel exprime un besoin d'équipement ou de fournitures (ordinateurs
 * par poste, téléphones, abonnements…), chiffré ligne par ligne et regroupé
 * en rubriques. La direction l'approuve ou le refuse ; le bon imprimé porte
 * les visas du demandeur, de la comptable et de la PDG.
 *
 * Distinct du bon de commande STANDARD (Achats), adressé à un fournisseur et
 * suivi jusqu'à la réception : celui-ci reste dans la maison.
 *
 * Tout est entier : quantités en unités, prix et montants en francs, taux
 * de remise en points de base (1 000 = 10 %).
 *
 * Remise : sur une ligne (« carte de visite offerte ») ou sur l'ensemble du
 * bon, en pourcentage ou en francs. La ligne porte son montant NET ; le
 * sous-total est la somme des lignes nettes, la remise du bon se déduit de
 * lui. Un pourcentage s'arrondit au franc le plus proche, par `BigInt`.
 */

import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { montantEnSaisie, montantSaisi } from "@/lib/saisie-montant";
import { lirePourcentBp } from "@/modules/projets/situations-regles";

export const LIGNES_MAX = 100;
export const QUANTITE_MAX = 1_000_000;
/** Mille milliards de francs : au-delà, c'est une faute de frappe. */
export const PRIX_MAX = 1_000_000_000_000;
const DESIGNATION_MAX = 200;
const RUBRIQUE_MAX = 120;

export type StatutCommandeInterne = "demande" | "approuve" | "rejete" | "annule";

export const MODES_REMISE = ["pourcentage", "montant"] as const;
export type ModeRemise = (typeof MODES_REMISE)[number];

/** Remise : `valeur` en points de base (pourcentage) ou en francs (montant). */
export interface RemiseCommande {
  mode: ModeRemise;
  valeur: number;
}

export interface LigneCommandeInterne {
  /** Regroupement à l'impression : « Achat d'ordinateurs ». Vide : sans rubrique. */
  rubrique: string;
  designation: string;
  quantite: number;
  prixUnitaire: number;
  /** Absente : pas de remise (et sur tous les bons antérieurs à la remise). */
  remise?: RemiseCommande;
}

export interface RubriqueCommande {
  rubrique: string;
  lignes: (LigneCommandeInterne & { montant: number; montantRemise: number })[];
  sousTotal: number;
}

type LigneChiffree = Pick<LigneCommandeInterne, "quantite" | "prixUnitaire" | "remise">;

const DIX_MILLE = BigInt(10_000);
/** Ajouté avant la division : arrondi au franc le plus proche, la moitié au-dessus. */
const DEMI_DIX_MILLE = BigInt(5_000);

/** Quantité × prix unitaire, avant remise. */
export function brutLigne(l: Pick<LigneCommandeInterne, "quantite" | "prixUnitaire">): number {
  const m = l.quantite * l.prixUnitaire;
  if (!Number.isSafeInteger(m)) throw new Error("Montant de ligne hors limites.");
  return m;
}

/**
 * Ce que la remise retire de `base`, en francs : le pourcentage arrondi au
 * franc le plus proche (produit en `BigInt`, jamais de flottant), le montant
 * tel quel. Jamais plus que la base.
 */
export function montantRemise(base: number, remise: RemiseCommande | null | undefined): number {
  if (!remise || base <= 0) return 0;
  const m = remise.mode === "pourcentage" ? Number((BigInt(base) * BigInt(remise.valeur) + DEMI_DIX_MILLE) / DIX_MILLE) : remise.valeur;
  return Math.min(base, m);
}

/** Montant NET de la ligne : brut moins sa remise. */
export function montantLigne(l: LigneChiffree): number {
  const brut = brutLigne(l);
  return brut - montantRemise(brut, l.remise);
}

/** Somme des lignes nettes, avant la remise du bon. */
export function sousTotalCommande(lignes: readonly LigneChiffree[]): number {
  const total = lignes.reduce((s, l) => s + montantLigne(l), 0);
  if (!Number.isSafeInteger(total)) throw new Error("Total hors limites.");
  return total;
}

/** Total du bon : lignes nettes, moins la remise du bon. */
export function totalCommande(lignes: readonly LigneChiffree[], remise?: RemiseCommande | null): number {
  const sousTotal = sousTotalCommande(lignes);
  return sousTotal - montantRemise(sousTotal, remise);
}

export interface DecompteCommande {
  /** Somme des quantités × prix, avant toute remise. */
  brut: number;
  /** Somme des remises de lignes. */
  remisesLignes: number;
  /** Somme des lignes nettes. */
  sousTotal: number;
  /** Remise du bon, sur le sous-total. */
  remise: number;
  total: number;
}

/** Le bon décompté : les remises retombent exactement sur l'écart entre brut et total. */
export function decompteCommande(lignes: readonly LigneChiffree[], remise?: RemiseCommande | null): DecompteCommande {
  const brut = lignes.reduce((s, l) => s + brutLigne(l), 0);
  const sousTotal = sousTotalCommande(lignes);
  const r = montantRemise(sousTotal, remise);
  return { brut, remisesLignes: brut - sousTotal, sousTotal, remise: r, total: sousTotal - r };
}

/** Une remise en toutes lettres courtes : « 10 % », « 15 000 F ». */
export function libelleRemise(r: RemiseCommande): string {
  return r.mode === "pourcentage" ? `${pourcentEnSaisie(r.valeur)} %` : `${fmt(r.valeur)} ${symboleCourt()}`;
}

/** Points de base vers la saisie française : 1050 → « 10,5 », 1000 → « 10 ». */
export function pourcentEnSaisie(bp: number): string {
  const decimales = String(bp % 100).padStart(2, "0").replace(/0+$/, "");
  return `${Math.floor(bp / 100)}${decimales ? `,${decimales}` : ""}`;
}

/** Une remise telle que le formulaire la remontre : mode et texte saisi. */
export function remiseEnSaisie(r: RemiseCommande | null | undefined): { mode: ModeRemise; saisie: string } {
  if (!r) return { mode: "pourcentage", saisie: "" };
  return { mode: r.mode, saisie: r.mode === "pourcentage" ? pourcentEnSaisie(r.valeur) : montantEnSaisie(r.valeur) };
}

/**
 * Lignes regroupées par rubrique, dans l'ordre où chaque rubrique apparaît
 * pour la première fois. Les sous-totaux retombent exactement sur le total.
 */
export function regrouperParRubrique(lignes: readonly LigneCommandeInterne[]): RubriqueCommande[] {
  const groupes = new Map<string, RubriqueCommande>();
  for (const l of lignes) {
    const cle = l.rubrique.trim();
    const groupe = groupes.get(cle) ?? { rubrique: cle, lignes: [], sousTotal: 0 };
    const montant = montantLigne(l);
    const montantRemiseLigne = brutLigne(l) - montant;
    groupes.set(cle, { ...groupe, lignes: [...groupe.lignes, { ...l, montant, montantRemise: montantRemiseLigne }], sousTotal: groupe.sousTotal + montant });
  }
  return [...groupes.values()];
}

/**
 * Libellé de rubrique repris en milieu de phrase (« Sous-total … ») : seule
 * l'initiale passe en minuscule. Le reste garde sa casse — « flotte Orange »
 * reste une marque — et un sigle en tête (« TVA », « BTP ») ne bouge pas.
 */
export function rubriqueEnPhrase(rubrique: string): string {
  const premierMot = rubrique.split(/[\s'’-]/)[0] ?? "";
  if (premierMot.length > 1 && premierMot === premierMot.toLocaleUpperCase("fr-FR")) return rubrique;
  return rubrique.charAt(0).toLocaleLowerCase("fr-FR") + rubrique.slice(1);
}

/** Nombre entier saisi : chiffres et espaces seulement. */
function entier(v: unknown): number | null {
  if (typeof v === "number") return Number.isSafeInteger(v) ? v : null;
  if (typeof v !== "string") return null;
  const propre = v.replace(/[\s  ]/g, "");
  return /^\d+$/.test(propre) ? Number(propre) : null;
}

/** Prix ou remise : un nombre vient de la base, déjà dans l'unité gardée ; un texte vient du clavier. */
function prixSaisi(v: unknown): number | null {
  if (typeof v !== "string") return entier(v);
  const n = montantSaisi(v);
  return Number.isNaN(n) ? null : n;
}

const chaine = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");

/**
 * Relit une remise : déjà propre (`{ mode, valeur }` en entiers, telle que
 * la base la garde) ou saisie (`mode` et `saisie` en texte : « 10,5 » pour
 * cent, « 15 000 » francs). Nulle si rien n'est saisi ou si elle vaut zéro ;
 * le message d'erreur sinon. `base` : le montant sur lequel elle porte.
 */
export function lireRemise(brut: unknown, base: number): RemiseCommande | null | string {
  if (brut === null || brut === undefined || brut === "") return null;
  if (typeof brut !== "object") return "Remise illisible.";
  const o = brut as Record<string, unknown>;
  const saisie = "saisie" in o;
  if (saisie && chaine(o.saisie) === "") return null;
  const mode = o.mode;
  if (mode !== "pourcentage" && mode !== "montant") return "Remise illisible : en pourcentage ou en montant.";
  let valeur: number | null;
  if (saisie) {
    const texte = chaine(o.saisie);
    valeur = mode === "pourcentage" ? lirePourcentBp(texte) : prixSaisi(texte);
  } else {
    valeur = typeof o.valeur === "number" && Number.isSafeInteger(o.valeur) ? o.valeur : null;
  }
  if (valeur === null || valeur < 0) return mode === "pourcentage" ? "Remise en pourcentage : deux décimales au plus (10 ou 12,5)." : "Remise illisible : des chiffres seulement.";
  if (valeur === 0) return null;
  if (mode === "pourcentage" && valeur > 10_000) return "Une remise ne dépasse pas 100 %.";
  if (mode === "montant" && valeur > base) return "La remise dépasse le montant sur lequel elle porte.";
  return { mode, valeur };
}

/**
 * Relit UNE ligne saisie (`n` : son rang, pour le message). Nulle si elle
 * est entièrement vide ; le message de son erreur sinon. Ne juge pas du bon
 * entier : une ligne offerte (remise de 100 %) vaut zéro franc.
 */
export function lireLigne(b: unknown, n: number): LigneCommandeInterne | null | string {
  const o = (typeof b === "object" && b !== null ? b : {}) as Record<string, unknown>;
  const rubrique = chaine(o.rubrique);
  const designation = chaine(o.designation);
  const vide = !designation && chaine(o.quantite) === "" && chaine(o.prixUnitaire) === "" && typeof o.quantite !== "number";
  if (vide) return null;
  if (!designation) return `Ligne ${n} : désignation manquante.`;
  if (designation.length > DESIGNATION_MAX) return `Ligne ${n} : désignation trop longue (${DESIGNATION_MAX} caractères au plus).`;
  if (rubrique.length > RUBRIQUE_MAX) return `Ligne ${n} : rubrique trop longue (${RUBRIQUE_MAX} caractères au plus).`;
  const quantite = entier(o.quantite);
  if (quantite === null || quantite < 1 || quantite > QUANTITE_MAX) return `Ligne ${n} : quantité en nombre entier, au moins 1.`;
  const prixUnitaire = prixSaisi(o.prixUnitaire);
  if (prixUnitaire === null || prixUnitaire > PRIX_MAX) return `Ligne ${n} : prix unitaire en chiffres.`;
  const brut = quantite * prixUnitaire;
  if (!Number.isSafeInteger(brut) || brut > PRIX_MAX) return `Ligne ${n} : montant hors limites.`;
  const remise = lireRemise(o.remise, brut);
  if (typeof remise === "string") return `Ligne ${n} : ${remise.charAt(0).toLocaleLowerCase("fr-FR")}${remise.slice(1)}`;
  return remise ? { rubrique, designation, quantite, prixUnitaire, remise } : { rubrique, designation, quantite, prixUnitaire };
}

/**
 * Relit les lignes envoyées par le navigateur. Rend les lignes propres, ou
 * le message de la première erreur. Une ligne entièrement vide est ignorée.
 */
export function lireLignes(brut: unknown): LigneCommandeInterne[] | string {
  if (!Array.isArray(brut)) return "Lignes illisibles.";
  const lignes: LigneCommandeInterne[] = [];
  for (const [i, b] of brut.entries()) {
    const ligne = lireLigne(b, i + 1);
    if (typeof ligne === "string") return ligne;
    if (ligne) lignes.push(ligne);
  }
  if (lignes.length === 0) return "Ajoutez au moins une ligne.";
  if (lignes.length > LIGNES_MAX) return `${LIGNES_MAX} lignes au plus par bon.`;
  const total = (() => {
    try {
      return sousTotalCommande(lignes);
    } catch {
      return null;
    }
  })();
  if (total === null || total > PRIX_MAX) return "Total hors limites : vérifiez les quantités et les prix.";
  if (total <= 0) return "Le bon ne peut pas totaliser zéro.";
  return lignes;
}

/**
 * Relit la remise du bon, sur le sous-total des lignes déjà relues. Le bon
 * garde toujours quelque chose à payer : une remise qui l'annule entièrement
 * est refusée.
 */
export function lireRemiseCommande(brut: unknown, lignes: readonly LigneCommandeInterne[]): RemiseCommande | null | string {
  const sousTotal = sousTotalCommande(lignes);
  const remise = lireRemise(brut, sousTotal);
  if (typeof remise === "string" || remise === null) return remise;
  if (montantRemise(sousTotal, remise) >= sousTotal) return "La remise ne peut pas ramener le bon à zéro.";
  return remise;
}
