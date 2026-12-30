import type { Ecriture } from "@/lib/comptabilite/ecritures";
import { COMPTES } from "@/lib/comptabilite/ecritures";
import { divideMoney } from "@/lib/money";
import { parametre } from "@/lib/parametres";
import { tauxTvaDefaut } from "@/lib/reglages";

import { CATEGORIES_IMMOBILISATION, cumulAuJour, type CategorieImmobilisation, type PlanAmortissement } from "./amortissements-regles";

/**
 * Sortie d'un équipement : valeur restante, prix conseillé, gain ou perte,
 * écritures. Deux choses à ne pas confondre :
 *
 * - la valeur comptable nette (prix d'achat moins amortissements) est une
 *   donnée comptable : c'est elle qui fixe le gain ou la perte ;
 * - le prix conseillé est une aide de l'application. Aucun texte ne l'impose,
 *   et il se règle dans Entreprise › Règles.
 *
 * Ce fichier ne dépend pas de la base : il se teste seul.
 */

export const MOTIFS_SORTIE = { vente: "Vente", rebut: "Mise au rebut", perte: "Perte ou vol" } as const;
export type MotifSortie = keyof typeof MOTIFS_SORTIE;
export const motifSortieConnu = (m: string): m is MotifSortie => Object.hasOwn(MOTIFS_SORTIE, m);

export const ETATS_BIEN = { bon: "Bon état", moyen: "État moyen", mauvais: "Mauvais état" } as const;
export type EtatBien = keyof typeof ETATS_BIEN;
export const etatBienConnu = (e: string): e is EtatBien => Object.hasOwn(ETATS_BIEN, e);

export const partEtat = (etat: EtatBien): number => (etat === "bon" ? 100 : parametre(etat === "moyen" ? "prixEtatMoyen" : "prixEtatMauvais"));

/** Valeur comptable nette au soir d'un jour. */
export const valeurNetteAuJour = (p: PlanAmortissement, jour: string): number => p.valeur - cumulAuJour(p, jour);

/**
 * Prix conseillé hors taxe : ce qu'il reste du prix d'achat après usure, avec
 * un plancher (un bien amorti qui roule encore se vend), puis selon l'état.
 */
export function prixConseille(p: PlanAmortissement, jour: string, etat: EtatBien): number {
  const plancher = divideMoney(p.valeur * parametre("prixPlancherBien"), 100);
  return divideMoney(Math.max(valeurNetteAuJour(p, jour), plancher) * partEtat(etat), 100);
}

/** Taxe au taux normal de l'entreprise, arrondie. */
export const taxeVente = (prixHt: number): number => divideMoney(prixHt * tauxTvaDefaut(), 10_000);

/** Gain (positif) ou perte (négatif) : prix hors taxe moins valeur comptable nette. */
export const resultatSortie = (c: { valeur: number; cumul: number; prixHt: number }): number => c.prixHt - (c.valeur - c.cumul);

export interface SaisieSortie {
  motif: MotifSortie;
  sortieLe: string;
  etat: EtatBien;
  acquereur: string | null;
  precision: string | null;
  prixHt: number;
  taxe: number;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Pourquoi la sortie ne tient pas ; nul si elle est bonne. */
export function refusSortie(p: PlanAmortissement, s: SaisieSortie, aujourdhui: string): string | null {
  if (!DATE.test(s.sortieLe)) return "Indiquez la date de sortie.";
  if (s.sortieLe > aujourdhui) return "La sortie ne peut pas être datée d'un jour à venir.";
  if (s.sortieLe < p.miseEnService) return "La sortie ne peut pas précéder la mise en service.";
  if (s.motif === "vente") {
    if (!Number.isSafeInteger(s.prixHt) || s.prixHt <= 0) return "Indiquez le prix de vente.";
    if (!Number.isSafeInteger(s.taxe) || s.taxe < 0) return "La taxe est invalide.";
    if (!s.acquereur) return "Indiquez l'acheteur.";
    return null;
  }
  if (s.prixHt !== 0 || s.taxe !== 0) return "Une sortie sans vente n'a pas de prix.";
  return s.precision ? null : "Dites pourquoi le bien sort.";
}

/** 811 et 821 pour l'incorporel, 812 et 822 pour le corporel. */
const comptesCession = (c: CategorieImmobilisation) => (CATEGORIES_IMMOBILISATION[c].compteDotation === "6812" ? { valeur: "811", prix: "821", nature: "incorporelles" } : { valeur: "812", prix: "822", nature: "corporelles" });

/** Le bien quitte le bilan : son usure cumulée se solde, le reste passe en charge. */
export function ecritureSortieBien(v: { categorie: CategorieImmobilisation; valeur: number; cumul: number; date: string; piece: string; libelle: string }): Ecriture {
  const c = CATEGORIES_IMMOBILISATION[v.categorie];
  const k = comptesCession(v.categorie);
  const nette = v.valeur - v.cumul;
  return {
    journal: "OD",
    date: v.date,
    piece: v.piece,
    libelle: v.libelle,
    lignes: [
      ...(v.cumul > 0 ? [{ compte: c.compteAmortissement, libelleCompte: `Amortissements, ${c.libelle.toLowerCase()}`, debit: v.cumul, credit: 0 }] : []),
      ...(nette > 0 ? [{ compte: k.valeur, libelleCompte: `Valeurs comptables des cessions d'immobilisations ${k.nature}`, debit: nette, credit: 0 }] : []),
      { compte: c.compte, libelleCompte: c.libelle, debit: 0, credit: v.valeur },
    ],
  };
}

/** Le prix dû par l'acheteur. */
export function ecritureVenteBien(v: { categorie: CategorieImmobilisation; prixHt: number; taxe: number; date: string; piece: string; libelle: string }): Ecriture {
  const k = comptesCession(v.categorie);
  return {
    journal: "OD",
    date: v.date,
    piece: v.piece,
    libelle: v.libelle,
    lignes: [
      { compte: "485", libelleCompte: "Créances sur cessions d'immobilisations", debit: v.prixHt + v.taxe, credit: 0 },
      { compte: k.prix, libelleCompte: `Produits des cessions d'immobilisations ${k.nature}`, debit: 0, credit: v.prixHt },
      ...(v.taxe > 0 ? [{ compte: COMPTES.tvaFacturee.numero, libelleCompte: COMPTES.tvaFacturee.libelle, debit: 0, credit: v.taxe }] : []),
    ],
  };
}

export function ecritureEncaissementBien(v: { montant: number; tresorerie: { numero: string; libelle: string; journal: "BQ" | "CA" }; date: string; piece: string; libelle: string }): Ecriture {
  return {
    journal: v.tresorerie.journal,
    date: v.date,
    piece: v.piece,
    libelle: v.libelle,
    lignes: [
      { compte: v.tresorerie.numero, libelleCompte: v.tresorerie.libelle, debit: v.montant, credit: 0 },
      { compte: "485", libelleCompte: "Créances sur cessions d'immobilisations", debit: 0, credit: v.montant },
    ],
  };
}
