/**
 * Générateur de DQE : règles pures, exécutées dans le navigateur (aperçu à
 * chaque frappe) et refaites côté serveur à l'enregistrement.
 *
 * À partir du type de bâtiment, de la surface au sol (emprise), du nombre de
 * niveaux et de la finition, il propose les postes d'un DQE de départ, lot
 * par lot. Chaque quantité vient d'un RATIO par m² — d'emprise pour les
 * fondations et la toiture, de plancher (emprise × niveaux) pour le reste —
 * corrigé par le type de bâtiment. Chaque prix vient de la bibliothèque
 * d'ouvrages de l'entreprise quand elle porte le même code, sinon d'un prix
 * indicatif ; l'un et l'autre valent pour une finition standard, et la
 * finition les corrige pour les lots de second œuvre.
 *
 * Ratios et prix indicatifs sont des ORDRES DE GRANDEUR de départ, à vérifier
 * par un conducteur de travaux : le DQE produit se relit et se corrige poste
 * par poste, comme un DQE saisi à la main.
 *
 * Tout en entiers : ratios en MILLIÈMES d'unité par m², facteurs en points
 * de base, quantités en millièmes, prix en francs.
 */

import { enFrancCfa } from "@/lib/reglages";

import { montantPoste, type Lot, type Unite } from "./dqe-regles";

/** Les prix de départ sont ceux du marché, en francs CFA : dans une autre devise ils seraient faux, donc ni chargés ni proposés. */
export const prixDepartDisponibles = (): boolean => enFrancCfa();
export const REFUS_PRIX_DEPART = "Les prix de départ sont en francs CFA. Dans votre monnaie, saisissez vos ouvrages dans la bibliothèque.";

const DIX_MILLE = BigInt(10_000);
const DEUX = BigInt(2);
const arrondi = (a: bigint, b: bigint) => (a * DEUX + b) / (b * DEUX);

export const TYPES_BATIMENT = {
  villa: "Villa de plain-pied",
  duplex: "Duplex (R+1)",
  immeuble: "Immeuble (R+2 et plus)",
  magasin: "Magasin ou entrepôt",
  ecole: "École ou centre de santé",
  bureaux: "Bureaux",
} as const;
export type TypeBatiment = keyof typeof TYPES_BATIMENT;
export const CLES_TYPES = Object.keys(TYPES_BATIMENT) as TypeBatiment[];

export const FINITIONS = {
  economique: { libelle: "Économique", facteurBp: 8_500 },
  standard: { libelle: "Standard", facteurBp: 10_000 },
  haut_standing: { libelle: "Haut standing", facteurBp: 14_500 },
} as const;
export type Finition = keyof typeof FINITIONS;
export const CLES_FINITIONS = Object.keys(FINITIONS) as Finition[];

/** Sur quoi porte le ratio d'un ouvrage. */
type Base = "emprise" | "plancher" | "etages" | "forfait";

export interface LigneGabarit {
  code: string;
  lot: Lot;
  designation: string;
  unite: Unite;
  base: Base;
  /** Millièmes d'unité par m² de la base ; pour un forfait, la quantité en millièmes. */
  ratio: number;
  /** Prix indicatif HT, finition standard. */
  prix: number;
  /** Déboursé sec indicatif. */
  debourse: number;
  /** Second œuvre : le prix suit la finition. */
  finition: boolean;
  /** Pour quels types de bâtiment (tous si absent). */
  types?: readonly TypeBatiment[];
}

const TOITURE_INCLINEE: readonly TypeBatiment[] = ["villa", "duplex", "magasin", "ecole"];
const TOITURE_TERRASSE: readonly TypeBatiment[] = ["immeuble", "bureaux"];

/** Le gabarit des ouvrages proposés, dans l'ordre du chantier. Codes `GEN-…` : ceux de la bibliothèque de départ. */
export const GABARIT: readonly LigneGabarit[] = [
  { code: "GEN-INS-01", lot: "installation", designation: "Installation et repli de chantier", unite: "ff", base: "forfait", ratio: 1_000, prix: 750_000, debourse: 580_000, finition: false },
  { code: "GEN-TER-01", lot: "terrassement", designation: "Décapage et nettoyage de l'emprise", unite: "m2", base: "emprise", ratio: 1_200, prix: 600, debourse: 450, finition: false },
  { code: "GEN-TER-02", lot: "terrassement", designation: "Fouilles en rigole et en puits", unite: "m3", base: "emprise", ratio: 350, prix: 4_500, debourse: 3_400, finition: false },
  { code: "GEN-TER-03", lot: "terrassement", designation: "Remblai compacté en sable", unite: "m3", base: "emprise", ratio: 300, prix: 7_500, debourse: 5_700, finition: false },
  { code: "GEN-FON-01", lot: "fondations", designation: "Béton de propreté dosé à 150 kg/m³", unite: "m3", base: "emprise", ratio: 40, prix: 65_000, debourse: 50_000, finition: false },
  { code: "GEN-FON-02", lot: "fondations", designation: "Béton armé dosé à 350 kg/m³ pour semelles et longrines", unite: "m3", base: "emprise", ratio: 130, prix: 195_000, debourse: 150_000, finition: false },
  { code: "GEN-FON-03", lot: "fondations", designation: "Maçonnerie d'agglos pleins de 15 en soubassement", unite: "m2", base: "emprise", ratio: 500, prix: 10_500, debourse: 8_000, finition: false },
  { code: "GEN-FON-04", lot: "fondations", designation: "Dallage en béton armé de 10 cm sur terre-plein", unite: "m2", base: "emprise", ratio: 1_000, prix: 13_500, debourse: 10_400, finition: false },
  { code: "GEN-GO-01", lot: "gros_oeuvre", designation: "Béton armé dosé à 350 kg/m³ pour poteaux, poutres et chaînages", unite: "m3", base: "plancher", ratio: 80, prix: 210_000, debourse: 162_000, finition: false },
  { code: "GEN-GO-02", lot: "gros_oeuvre", designation: "Plancher en corps creux de 16+4 (hourdis)", unite: "m2", base: "etages", ratio: 1_000, prix: 32_000, debourse: 24_600, finition: false },
  { code: "GEN-GO-03", lot: "gros_oeuvre", designation: "Maçonnerie d'agglos creux de 15 en élévation", unite: "m2", base: "plancher", ratio: 1_100, prix: 8_500, debourse: 6_500, finition: false },
  { code: "GEN-GO-04", lot: "gros_oeuvre", designation: "Escalier en béton armé", unite: "m3", base: "etages", ratio: 25, prix: 230_000, debourse: 177_000, finition: false, types: ["duplex", "immeuble", "bureaux", "ecole"] },
  { code: "GEN-CC-01", lot: "charpente_couverture", designation: "Charpente métallique et couverture en bac aluminium", unite: "m2", base: "emprise", ratio: 1_200, prix: 24_000, debourse: 18_500, finition: true, types: TOITURE_INCLINEE },
  { code: "GEN-ET-01", lot: "etancheite", designation: "Étanchéité multicouche de toiture-terrasse avec protection", unite: "m2", base: "emprise", ratio: 1_050, prix: 16_000, debourse: 12_300, finition: true, types: TOITURE_TERRASSE },
  { code: "GEN-END-01", lot: "enduits", designation: "Enduit au mortier de ciment, intérieur et extérieur", unite: "m2", base: "plancher", ratio: 2_600, prix: 3_200, debourse: 2_450, finition: false },
  { code: "GEN-MEN-01", lot: "menuiserie", designation: "Portes intérieures en bois isoplane, huisserie comprise", unite: "u", base: "plancher", ratio: 80, prix: 125_000, debourse: 96_000, finition: true },
  { code: "GEN-MEN-02", lot: "menuiserie", designation: "Fenêtres et baies en aluminium vitré", unite: "m2", base: "plancher", ratio: 120, prix: 60_000, debourse: 46_000, finition: true },
  { code: "GEN-MEN-03", lot: "menuiserie", designation: "Porte d'entrée métallique sécurisée", unite: "u", base: "forfait", ratio: 1_000, prix: 450_000, debourse: 345_000, finition: true },
  { code: "GEN-PLB-01", lot: "plomberie", designation: "Plomberie et appareils sanitaires (par m² de plancher)", unite: "m2", base: "plancher", ratio: 1_000, prix: 9_500, debourse: 7_300, finition: true },
  { code: "GEN-ELE-01", lot: "electricite", designation: "Électricité courants forts et faibles (par m² de plancher)", unite: "m2", base: "plancher", ratio: 1_000, prix: 11_000, debourse: 8_450, finition: true },
  { code: "GEN-REV-01", lot: "revetements", designation: "Carrelage de sol, plinthes comprises", unite: "m2", base: "plancher", ratio: 850, prix: 13_000, debourse: 10_000, finition: true },
  { code: "GEN-REV-02", lot: "revetements", designation: "Faïence murale des pièces d'eau", unite: "m2", base: "plancher", ratio: 150, prix: 14_000, debourse: 10_800, finition: true },
  { code: "GEN-FP-01", lot: "faux_plafonds", designation: "Faux plafond en plaques de plâtre", unite: "m2", base: "plancher", ratio: 900, prix: 9_500, debourse: 7_300, finition: true },
  { code: "GEN-PEI-01", lot: "peinture", designation: "Peinture intérieure et extérieure, deux couches", unite: "m2", base: "plancher", ratio: 2_600, prix: 2_700, debourse: 2_050, finition: true },
  { code: "GEN-VRD-01", lot: "vrd", designation: "Réseaux extérieurs, fosse septique et puisard", unite: "ens", base: "forfait", ratio: 1_000, prix: 1_200_000, debourse: 920_000, finition: false },
];

/**
 * Correction des ratios par type de bâtiment, en points de base (10 000 =
 * inchangé). Un magasin a peu de cloisons et de portes ; une école plus de
 * menuiseries ; un immeuble plus de béton.
 */
const FACTEURS_TYPE: Partial<Record<TypeBatiment, Partial<Record<string, number>>>> = {
  magasin: { "GEN-GO-03": 6_000, "GEN-MEN-01": 3_000, "GEN-REV-01": 4_000, "GEN-REV-02": 3_000, "GEN-FP-01": 4_000, "GEN-PLB-01": 4_000, "GEN-ELE-01": 7_000, "GEN-END-01": 7_000, "GEN-PEI-01": 7_000 },
  ecole: { "GEN-MEN-02": 14_000, "GEN-REV-02": 6_000, "GEN-PLB-01": 7_000 },
  immeuble: { "GEN-GO-01": 12_500, "GEN-FON-02": 14_000 },
  bureaux: { "GEN-MEN-01": 8_000, "GEN-MEN-02": 13_000, "GEN-REV-02": 6_000, "GEN-PLB-01": 7_000, "GEN-ELE-01": 12_000 },
};

export interface SaisieGenerateur {
  type: string;
  finition: string;
  /** Emprise au sol, en m² entiers. */
  emprise: number;
  niveaux: number;
}

export const EMPRISE_MAX = 100_000;
export const NIVEAUX_MAX = 20;

export function refusSaisieGenerateur(s: SaisieGenerateur): string | null {
  if (!(CLES_TYPES as string[]).includes(s.type)) return "Choisissez le type de bâtiment.";
  if (!(CLES_FINITIONS as string[]).includes(s.finition)) return "Choisissez le niveau de finition.";
  if (!Number.isSafeInteger(s.emprise) || s.emprise < 10 || s.emprise > EMPRISE_MAX) return "Surface au sol : un nombre entier de m², de 10 à 100 000.";
  if (!Number.isSafeInteger(s.niveaux) || s.niveaux < 1 || s.niveaux > NIVEAUX_MAX) return "Niveaux : de 1 à 20.";
  if (s.type === "villa" && s.niveaux !== 1) return "Une villa de plain-pied a un seul niveau : choisissez « Duplex » ou « Immeuble ».";
  return null;
}

/** Prix tiré de la bibliothèque de l'entreprise, par code d'ouvrage. */
export interface PrixBibliotheque {
  ouvrageId: string;
  prixUnitaire: number;
  debourseUnitaire: number;
}

export interface LigneGeneree {
  code: string;
  lot: Lot;
  designation: string;
  unite: Unite;
  quantiteMilliemes: number;
  prixUnitaire: number;
  debourseUnitaire: number;
  /** L'ouvrage de la bibliothèque qui a donné le prix, sinon nul (prix indicatif). */
  ouvrageId: string | null;
  montant: number;
}

export interface Generation {
  lignes: LigneGeneree[];
  /** Surface de plancher : emprise × niveaux. */
  plancher: number;
  totalHt: number;
  /** Lignes au prix indicatif, faute d'ouvrage du même code en bibliothèque. */
  prixIndicatifs: number;
  /** Prix moyen HT au m² de plancher, arrondi au franc. */
  prixM2: number;
}

const appliquer = (v: number, bp: number) => Number(arrondi(BigInt(v) * BigInt(bp), DIX_MILLE));

/** Les postes proposés, chiffrés. `prix` : la bibliothèque de l'entreprise, par code. */
export function generer(s: SaisieGenerateur, prix: ReadonlyMap<string, PrixBibliotheque> = new Map()): Generation {
  const refus = refusSaisieGenerateur(s);
  if (refus) throw new Error(refus);
  const type = s.type as TypeBatiment;
  const finition = FINITIONS[s.finition as Finition].facteurBp;
  const plancher = s.emprise * s.niveaux;
  const etages = s.emprise * (s.niveaux - 1) + (TOITURE_TERRASSE.includes(type) ? s.emprise : 0);
  const facteurs = FACTEURS_TYPE[type] ?? {};
  const lignes: LigneGeneree[] = [];
  for (const g of GABARIT) {
    if (g.types && !g.types.includes(type)) continue;
    const surface = g.base === "emprise" ? s.emprise : g.base === "plancher" ? plancher : g.base === "etages" ? etages : 1;
    if (surface === 0) continue;
    const quantite = g.base === "forfait" ? g.ratio : appliquer(surface * g.ratio, facteurs[g.code] ?? 10_000);
    if (quantite === 0) continue;
    const bib = prix.get(g.code);
    // La bibliothèque porte les prix d'une finition standard : la finition les corrige, comme les prix indicatifs.
    const facteurPrix = g.finition ? finition : 10_000;
    const prixUnitaire = appliquer(bib ? bib.prixUnitaire : g.prix, facteurPrix);
    const debourseUnitaire = appliquer(bib ? bib.debourseUnitaire : g.debourse, facteurPrix);
    lignes.push({
      code: g.code,
      lot: g.lot,
      designation: g.designation,
      unite: g.unite,
      quantiteMilliemes: quantite,
      prixUnitaire,
      debourseUnitaire,
      ouvrageId: bib?.ouvrageId ?? null,
      montant: montantPoste(quantite, prixUnitaire),
    });
  }
  const totalHt = lignes.reduce((t, l) => t + l.montant, 0);
  return {
    lignes,
    plancher,
    totalHt,
    prixIndicatifs: lignes.filter((l) => l.ouvrageId === null).length,
    prixM2: plancher > 0 ? Number(arrondi(BigInt(totalHt), BigInt(plancher))) : 0,
  };
}

/** Les ouvrages de la bibliothèque de départ : le gabarit, au prix indicatif standard. */
export function ouvragesDeDepart() {
  return GABARIT.map((g) => {
    const autres = g.debourse;
    // Déboursé indicatif réparti 60 % matériaux, 30 % main-d'œuvre, 10 % matériel, au franc près.
    const materiaux = Number(arrondi(BigInt(autres) * BigInt(6_000), DIX_MILLE));
    const mainOeuvre = Number(arrondi(BigInt(autres) * BigInt(3_000), DIX_MILLE));
    return {
      code: g.code,
      lot: g.lot,
      designation: g.designation,
      unite: g.unite,
      materiaux,
      mainOeuvre,
      materiel: autres - materiaux - mainOeuvre,
      coefficientBp: 13_000,
      prixUnitaire: g.prix,
      description: "Prix indicatif de départ, à vérifier et ajuster aux prix de l'entreprise.",
    };
  });
}
