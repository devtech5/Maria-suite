import {
  ecritureAvoir,
  ecritureFacture,
  type Ecriture,
  type LignePiece,
} from "@/lib/comptabilite/ecritures";
import { percentOf } from "@/lib/money";
import { montantLigne } from "@/lib/quantite";

/**
 * Calcul d'une pièce commerciale.
 *
 * Logique pure : c'est ici que se décident le montant d'une ligne et les totaux
 * d'une facture. La TVA n'est PAS recalculée à part : elle est lue dans
 * l'écriture que la facture produira. Deux calculs indépendants finiraient par
 * différer d'un franc — la facture remise au client dirait une TVA, le journal
 * une autre, et la déclaration ne retomberait sur aucune des deux.
 */

export interface LigneSaisie {
  designation: string;
  /** En millièmes d'unité. */
  quantite: number;
  /** Prix unitaire hors taxes, en francs entiers. */
  prixUnitaireHt: number;
  /** Remise de ligne en francs entiers. */
  remise: number;
  /** Points de base : 1800 = 18 %. */
  tauxTva: number;
  compteVente: string;
}

export interface TotauxPiece {
  totalHt: number;
  totalTva: number;
  totalTtc: number;
  /** Base et taxe par taux, pour le pied de facture. */
  parTaux: { tauxTva: number; base: number; tva: number }[];
}

const LIBELLE_COMPTE: Record<string, string> = {
  "701": "Ventes de marchandises",
  "705": "Travaux facturés",
  "706": "Services vendus",
  "707": "Ventes de produits accessoires",
};

/** Montant hors taxes d'une ligne, remise déduite. Jamais négatif. */
export function montantHtLigne(
  ligne: Pick<LigneSaisie, "quantite" | "prixUnitaireHt" | "remise">,
): number {
  return Math.max(0, montantLigne(ligne.prixUnitaireHt, ligne.quantite) - ligne.remise);
}

/** Lignes au format du moteur d'écritures (taux en pour cent). */
export function versLignesPiece(lignes: LigneSaisie[]): LignePiece[] {
  return lignes.map((ligne) => ({
    designation: ligne.designation,
    montantHT: montantHtLigne(ligne),
    tauxTVA: ligne.tauxTva / 100,
    compte: ligne.compteVente,
    libelleCompte: LIBELLE_COMPTE[ligne.compteVente] ?? "Ventes",
  }));
}

/**
 * Écriture que la pièce produira à l'émission.
 *
 * Facture : 411 au débit pour le TTC, produits et TVA au crédit. Avoir :
 * l'inverse. Un devis n'en produit pas — il n'engage rien.
 */
export function ecritureDePiece(piece: {
  nature: "facture" | "avoir";
  numero: string;
  date: string;
  client: string;
  compteAuxiliaire: string;
  lignes: LigneSaisie[];
}): Ecriture {
  const source = {
    numero: piece.numero,
    date: piece.date,
    client: piece.client,
    compteAuxiliaire: piece.compteAuxiliaire,
    lignes: versLignesPiece(piece.lignes),
  };
  return piece.nature === "avoir" ? ecritureAvoir(source) : ecritureFacture(source);
}

/**
 * Totaux d'une pièce, cohérents au franc près avec son écriture.
 *
 * La TVA est calculée par groupe (compte, taux), exactement comme le moteur
 * d'écritures la passe au journal.
 */
export function totaliserPiece(lignes: LigneSaisie[]): TotauxPiece {
  const totalHt = lignes.reduce((somme, ligne) => somme + montantHtLigne(ligne), 0);

  if (lignes.length === 0 || totalHt === 0) {
    return { totalHt, totalTva: 0, totalTtc: totalHt, parTaux: [] };
  }

  const ecriture = ecritureFacture({
    numero: "CALCUL",
    date: "2000-01-01",
    client: "",
    compteAuxiliaire: "",
    lignes: versLignesPiece(lignes),
  });

  const totalTtc = ecriture.lignes[0].debit;
  const totalTva = totalTtc - totalHt;

  // Base et taxe par taux, avec le même groupement (compte, taux) que le
  // journal : la somme des taxes par taux retombe sur le total.
  const groupes = new Map<string, { tauxTva: number; base: number }>();
  for (const ligne of lignes) {
    const cle = `${ligne.compteVente}|${ligne.tauxTva}`;
    const groupe = groupes.get(cle) ?? { tauxTva: ligne.tauxTva, base: 0 };
    groupe.base += montantHtLigne(ligne);
    groupes.set(cle, groupe);
  }

  const parTauxMap = new Map<number, { tauxTva: number; base: number; tva: number }>();
  for (const groupe of groupes.values()) {
    // Même formule que le moteur d'écritures, au caractère près.
    const tva = percentOf(groupe.base, groupe.tauxTva / 100);
    const cumul = parTauxMap.get(groupe.tauxTva) ?? { tauxTva: groupe.tauxTva, base: 0, tva: 0 };
    cumul.base += groupe.base;
    cumul.tva += tva;
    parTauxMap.set(groupe.tauxTva, cumul);
  }

  return {
    totalHt,
    totalTva,
    totalTtc,
    parTaux: [...parTauxMap.values()].sort((a, b) => b.tauxTva - a.tauxTva),
  };
}

export interface LigneAReprendre {
  id: string;
  quantite: number;
  prixUnitaireHt: number;
  remise: number;
}

/**
 * Lignes d'un avoir partiel : pour chaque ligne de facture, la quantité reprise
 * et sa part de la remise. La part se calcule sur le CUMUL déjà repris : trois
 * avoirs d'un tiers rendent la remise entière, sans franc perdu en route.
 */
export function lignesAvoirPartiel<L extends LigneAReprendre>(
  lignes: readonly L[],
  dejaRepris: ReadonlyMap<string, number>,
  demandes: readonly { ligneId: string; quantite: number }[],
): { ligne: L; quantite: number; remise: number }[] {
  const voulu = new Map(demandes.filter((d) => d.quantite !== 0).map((d) => [d.ligneId, d.quantite]));
  if (voulu.size === 0) throw new Error("Indiquez la quantité à reprendre sur au moins une ligne.");
  const remiseJusqua = (l: L, q: number) => Math.round((l.remise * q) / l.quantite);
  const reprises = lignes.flatMap((ligne) => {
    const quantite = voulu.get(ligne.id);
    if (quantite === undefined) return [];
    voulu.delete(ligne.id);
    const deja = dejaRepris.get(ligne.id) ?? 0;
    if (!Number.isInteger(quantite) || quantite < 0) throw new Error("Quantité à reprendre invalide.");
    if (deja + quantite > ligne.quantite) throw new Error("Un avoir ne reprend pas plus que ce qui a été facturé.");
    return [{ ligne, quantite, remise: remiseJusqua(ligne, deja + quantite) - remiseJusqua(ligne, deja) }];
  });
  if (voulu.size > 0) throw new Error("Une ligne à reprendre n'est pas sur cette facture.");
  return reprises;
}

/** Reste dû sur une facture, d'après les règlements reçus. Jamais négatif. */
export function resteDu(totalTtc: number, regle: number): number {
  return Math.max(0, totalTtc - regle);
}

/**
 * Échéance d'une facture : date de la pièce + délai du client, en jours.
 * Calculée à midi UTC pour ne jamais basculer la veille.
 */
export function echeanceDe(dateIso: string, delaiJours: number): string {
  const date = new Date(`${dateIso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + Math.max(0, delaiJours));
  return date.toISOString().slice(0, 10);
}

/** Préfixe de numérotation par nature. */
export const PREFIXE_PIECE = { devis: "DEV", facture: "FAC", avoir: "AVO" } as const;

/**
 * Ce qu'on peut faire d'une facture client émise ou annulée. Qui annule les
 * factures le fait par avoir tant qu'aucun règlement n'est reçu ; qui
 * administre la rectifie, l'annule même réglée, la supprime. L'avoir partiel
 * reprend une partie des quantités, dans la limite du reste dû ; une facture de
 * situation n'en reçoit pas, elle se corrige par sa situation.
 */
export function gestesFactureClient(
  f: { nature: "devis" | "facture" | "avoir"; statut: string; regle: number; avoirsPartiels: number; netAPayer: number; situationNumero: string | null },
  droits: { annuler: boolean; administrer: boolean },
): { modifier: boolean; annuler: boolean; supprimer: boolean; avoirPartiel: boolean } {
  if (f.nature !== "facture") return { modifier: false, annuler: false, supprimer: false, avoirPartiel: false };
  const emise = f.statut === "emise";
  // Des avoirs partiels émis : ils s'annulent d'abord, sinon la marchandise serait reprise deux fois.
  const entiere = f.avoirsPartiels === 0;
  return {
    modifier: emise && entiere && droits.administrer,
    annuler: emise && entiere && (droits.administrer || (droits.annuler && f.regle === 0)),
    supprimer: ((emise && entiere) || f.statut === "annulee") && droits.administrer,
    avoirPartiel: emise && f.situationNumero === null && f.netAPayer > f.regle && (droits.administrer || droits.annuler),
  };
}

/**
 * Ce qu'on peut faire d'un devis émis. Qui établit les pièces annule un devis
 * envoyé, pas encore accepté ; qui administre les devis le modifie (nouvelle
 * version), l'annule ou le supprime tant qu'il n'est pas facturé.
 */
export function gestesDevis(
  d: { nature: "devis" | "facture" | "avoir"; statut: string },
  droits: { gerer: boolean; administrer: boolean },
): { modifier: boolean; annuler: boolean; supprimer: boolean } {
  if (d.nature !== "devis" || d.statut === "brouillon" || d.statut === "convertie") return { modifier: false, annuler: false, supprimer: false };
  const vivant = d.statut !== "annulee";
  return {
    modifier: vivant && droits.administrer,
    annuler: vivant && (droits.administrer || (droits.gerer && d.statut === "emise")),
    supprimer: droits.administrer,
  };
}

/**
 * Ce qu'on peut faire d'un avoir : qui administre les avoirs annule un avoir
 * émis (la facture redevient à encaisser) et supprime un avoir émis ou annulé.
 * Un avoir ne se modifie pas : on l'annule et on en émet un autre.
 */
export function gestesAvoir(
  a: { nature: "devis" | "facture" | "avoir"; statut: string },
  droits: { administrer: boolean },
): { annuler: boolean; supprimer: boolean } {
  if (a.nature !== "avoir" || !droits.administrer) return { annuler: false, supprimer: false };
  return { annuler: a.statut === "emise", supprimer: a.statut === "emise" || a.statut === "annulee" };
}
