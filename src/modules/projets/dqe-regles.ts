/**
 * Bibliothèque d'ouvrages et DQE : règles pures, sans base.
 *
 * Un ouvrage est un prix unitaire réutilisable (« Béton armé pour poteaux, le
 * m³ ») : son déboursé sec par unité — matériaux, main-d'œuvre, matériel — et
 * le coefficient de vente qui en tire le prix. Le DQE (devis quantitatif et
 * estimatif) d'un chantier aligne des postes : un ouvrage, une quantité, un
 * prix unitaire. Le montant d'un poste est quantité × prix unitaire.
 *
 * Montants en francs entiers ; quantités en MILLIÈMES d'unité (12,5 m³ se
 * stocke 12 500) ; coefficient et TVA en points de base (13 000 = × 1,30,
 * 1 800 = 18 %). Les produits passent par `BigInt` : 900 000 unités à
 * 50 millions de francs dépassent 2^53.
 */

const MILLE = BigInt(1_000);
const DIX_MILLE = BigInt(10_000);
const DEUX = BigInt(2);

/** Division entière arrondie au plus proche (demi vers le haut), pour des entiers positifs. */
function diviserArrondi(a: bigint, b: bigint): bigint {
  return (a * DEUX + b) / (b * DEUX);
}

/**
 * Les lots d'un bâtiment, dans l'ordre du chantier. Un poste du DQE se range
 * sous son lot ; le DQE imprimé suit cet ordre, avec un sous-total par lot.
 */
export const LOTS = {
  installation: "Installation de chantier",
  terrassement: "Terrassements",
  fondations: "Fondations",
  gros_oeuvre: "Gros œuvre (élévation)",
  charpente_couverture: "Charpente et couverture",
  etancheite: "Étanchéité",
  enduits: "Enduits et ravalement",
  menuiserie: "Menuiseries",
  plomberie: "Plomberie et sanitaires",
  electricite: "Électricité",
  revetements: "Revêtements de sols et murs",
  faux_plafonds: "Faux plafonds",
  peinture: "Peinture",
  vrd: "VRD et aménagements extérieurs",
  divers: "Divers",
} as const;
export type Lot = keyof typeof LOTS;
export const CLES_LOTS = Object.keys(LOTS) as Lot[];
export const estLot = (v: string): v is Lot => (CLES_LOTS as string[]).includes(v);

/** Les unités de mesure d'un DQE. `ens` et `ff` (forfait) se comptent comme des pièces. */
export const UNITES = {
  m3: "m³",
  m2: "m²",
  ml: "ml",
  kg: "kg",
  t: "t",
  u: "u",
  ens: "ens",
  ff: "ff",
} as const;
export type Unite = keyof typeof UNITES;
export const CLES_UNITES = Object.keys(UNITES) as Unite[];
export const estUnite = (v: string): v is Unite => (CLES_UNITES as string[]).includes(v);

/** Retrouve une unité tapée à la main ou collée d'un tableur : « m3 », « M² », « ML », « forfait ». */
export function lireUnite(texte: string): Unite | null {
  const t = texte
    .trim()
    .toLowerCase()
    .replace("³", "3")
    .replace("²", "2")
    .replace(/\s|\./g, "");
  const alias: Record<string, Unite> = {
    m3: "m3",
    mc: "m3",
    m2: "m2",
    mq: "m2",
    ml: "ml",
    m: "ml",
    kg: "kg",
    t: "t",
    tonne: "t",
    u: "u",
    unite: "u",
    unité: "u",
    pce: "u",
    piece: "u",
    pièce: "u",
    nbre: "u",
    ens: "ens",
    ensemble: "ens",
    ff: "ff",
    forfait: "ff",
    fft: "ff",
  };
  return alias[t] ?? null;
}

/** Bornes de saisie : au-delà, c'est une faute de frappe. */
export const QUANTITE_MAX_MILLIEMES = 1_000_000_000; // un million d'unités
export const PRIX_UNITAIRE_MAX = 10_000_000_000; // dix milliards de francs
export const COEFFICIENT_MIN_BP = 10_000;
export const COEFFICIENT_MAX_BP = 30_000;
export const COEFFICIENT_DEFAUT_BP = 13_000;

/**
 * Lit un nombre décimal français (« 12,5 », « 1 254.300 ») en millièmes ;
 * null s'il n'en est pas un ou porte plus de trois décimales.
 */
export function lireQuantite(texte: string): number | null {
  const t = texte.trim().replace(/[\s  ]/g, "").replace(",", ".");
  const m = /^(\d+)(?:\.(\d{1,3}))?$/.exec(t);
  if (!m) return null;
  const entier = Number(m[1]);
  const decimales = Number((m[2] ?? "").padEnd(3, "0"));
  const v = entier * 1_000 + decimales;
  return Number.isSafeInteger(v) ? v : null;
}

/** Lit un prix en francs entiers, espaces de milliers tolérés ; null sinon. Une virgule suivie de zéros passe (« 12 500,00 »). */
export function lireFrancs(texte: string): number | null {
  const t = texte.trim().replace(/[\s  ]/g, "").replace(/[.,]0+$/, "");
  if (!/^\d+$/.test(t)) return null;
  const v = Number(t);
  return Number.isSafeInteger(v) ? v : null;
}

/** Lit un coefficient (« 1,30 ») en points de base ; null sinon. */
export function lireCoefficientBp(texte: string): number | null {
  const t = texte.trim().replace(",", ".");
  const m = /^(\d+)(?:\.(\d{1,4}))?$/.exec(t);
  if (!m) return null;
  return Number(m[1]) * 10_000 + Number((m[2] ?? "").padEnd(4, "0"));
}

/** Montant d'un poste : quantité (millièmes) × prix unitaire, arrondi au franc. */
export function montantPoste(quantiteMilliemes: number, prixUnitaire: number): number {
  return Number(diviserArrondi(BigInt(quantiteMilliemes) * BigInt(prixUnitaire), MILLE));
}

export interface DebourseUnitaire {
  materiaux: number;
  mainOeuvre: number;
  materiel: number;
}

export const debourseTotal = (d: DebourseUnitaire) => d.materiaux + d.mainOeuvre + d.materiel;

/** Le prix de vente proposé : déboursé sec × coefficient, arrondi au franc. */
export function prixPropose(d: DebourseUnitaire, coefficientBp: number): number {
  return Number(diviserArrondi(BigInt(debourseTotal(d)) * BigInt(coefficientBp), DIX_MILLE));
}

export interface SaisieOuvrage extends DebourseUnitaire {
  code: string;
  lot: string;
  designation: string;
  unite: string;
  coefficientBp: number;
  /** Prix de vente unitaire HT. */
  prixUnitaire: number;
  description?: string | null;
}

const entierPositif = (v: number, max: number) => Number.isSafeInteger(v) && v >= 0 && v <= max;

/** Le motif du refus d'un ouvrage, ou null s'il est recevable. */
export function refusOuvrage(o: SaisieOuvrage): string | null {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,19}$/.test(o.code.trim())) return "Code : 1 à 20 lettres, chiffres, points ou tirets (ex. GO-010).";
  if (!estLot(o.lot)) return "Choisissez le lot de l'ouvrage.";
  const d = o.designation.trim();
  if (d.length < 3 || d.length > 300) return "Désignation : de 3 à 300 caractères.";
  if (!estUnite(o.unite)) return "Choisissez l'unité de l'ouvrage.";
  for (const [v, libelle] of [
    [o.materiaux, "Matériaux"],
    [o.mainOeuvre, "Main-d'œuvre"],
    [o.materiel, "Matériel"],
  ] as const) {
    if (!entierPositif(v, PRIX_UNITAIRE_MAX)) return `${libelle} : un montant en francs entiers.`;
  }
  if (!Number.isSafeInteger(o.coefficientBp) || o.coefficientBp < COEFFICIENT_MIN_BP || o.coefficientBp > COEFFICIENT_MAX_BP)
    return "Coefficient de vente : entre 1 et 3 (ex. 1,30).";
  if (!entierPositif(o.prixUnitaire, PRIX_UNITAIRE_MAX) || o.prixUnitaire === 0) return "Prix unitaire : un montant en francs entiers, supérieur à zéro.";
  if ((o.description ?? "").length > 1000) return "Description : 1 000 caractères au plus.";
  return null;
}

export interface SaisiePoste {
  lot: string;
  designation: string;
  unite: string;
  quantiteMilliemes: number;
  prixUnitaire: number;
  /** Déboursé sec unitaire, repris de l'ouvrage ; 0 pour un poste libre. */
  debourseUnitaire: number;
}

/** Le motif du refus d'un poste du DQE, ou null. */
export function refusPoste(p: SaisiePoste): string | null {
  if (!estLot(p.lot)) return "Choisissez le lot du poste.";
  const d = p.designation.trim();
  if (d.length < 2 || d.length > 300) return "Désignation : de 2 à 300 caractères.";
  if (!estUnite(p.unite)) return "Choisissez l'unité du poste.";
  if (!entierPositif(p.quantiteMilliemes, QUANTITE_MAX_MILLIEMES)) return "Quantité : un nombre positif, trois décimales au plus.";
  if (!entierPositif(p.prixUnitaire, PRIX_UNITAIRE_MAX)) return "Prix unitaire : un montant en francs entiers.";
  if (!entierPositif(p.debourseUnitaire, PRIX_UNITAIRE_MAX)) return "Déboursé : un montant en francs entiers.";
  return null;
}

export interface Poste {
  id: string;
  lot: Lot;
  rang: number;
  code: string | null;
  designation: string;
  unite: Unite;
  quantiteMilliemes: number;
  prixUnitaire: number;
  debourseUnitaire: number;
}

export interface PosteChiffre extends Poste {
  /** Numéro d'ordre imprimé : « 3.2 » = deuxième poste du troisième lot présent. */
  numero: string;
  montant: number;
  debourse: number;
}

export interface LotChiffre {
  lot: Lot;
  libelle: string;
  numero: number;
  postes: PosteChiffre[];
  montant: number;
  debourse: number;
}

export interface DqeChiffre {
  lots: LotChiffre[];
  totalHt: number;
  tauxTvaBp: number;
  tva: number;
  totalTtc: number;
  /** Déboursé sec total des postes (ceux sans déboursé comptent zéro). */
  debourse: number;
  /** Marge brute HT : total HT − déboursé, sur les seuls postes chiffrés en déboursé. */
  marge: number;
  /** Postes dont le déboursé n'est pas connu (poste libre ou ouvrage sans déboursé). */
  postesSansDebourse: number;
}

/** Range les postes par lot (ordre du chantier, puis ordre de saisie), les numérote et totalise. */
export function chiffrerDqe(postes: readonly Poste[], tauxTvaBp: number): DqeChiffre {
  const lots: LotChiffre[] = [];
  let numeroLot = 0;
  for (const lot of CLES_LOTS) {
    const ceux = postes.filter((p) => p.lot === lot).sort((a, b) => a.rang - b.rang);
    if (ceux.length === 0) continue;
    numeroLot += 1;
    const chiffres = ceux.map((p, i) => ({
      ...p,
      numero: `${numeroLot}.${i + 1}`,
      montant: montantPoste(p.quantiteMilliemes, p.prixUnitaire),
      debourse: montantPoste(p.quantiteMilliemes, p.debourseUnitaire),
    }));
    lots.push({
      lot,
      libelle: LOTS[lot],
      numero: numeroLot,
      postes: chiffres,
      montant: chiffres.reduce((s, p) => s + p.montant, 0),
      debourse: chiffres.reduce((s, p) => s + p.debourse, 0),
    });
  }
  const tous = lots.flatMap((l) => l.postes);
  const totalHt = lots.reduce((s, l) => s + l.montant, 0);
  const debourse = lots.reduce((s, l) => s + l.debourse, 0);
  const avecDebourse = tous.filter((p) => p.debourseUnitaire > 0);
  const tva = Number(diviserArrondi(BigInt(totalHt) * BigInt(tauxTvaBp), DIX_MILLE));
  return {
    lots,
    totalHt,
    tauxTvaBp,
    tva,
    totalTtc: totalHt + tva,
    debourse,
    marge: avecDebourse.reduce((s, p) => s + p.montant - p.debourse, 0),
    postesSansDebourse: tous.length - avecDebourse.length,
  };
}

/** Taux de marge sur le prix de vente, en points de base ; null sans vente. */
export function tauxMargeBp(montant: number, debourse: number): number | null {
  if (montant <= 0) return null;
  // Troncature vers zéro : une marge de 12,345 % s'affiche 12,34 %, une perte reste négative.
  return Number((BigInt(montant - debourse) * DIX_MILLE) / BigInt(montant));
}

export interface LigneCollee {
  ligne: number;
  designation: string;
  unite: Unite;
  quantiteMilliemes: number;
  prixUnitaire: number;
}

export interface LectureCollage {
  lignes: LigneCollee[];
  /** Lignes ignorées, avec leur numéro et la raison. */
  refus: { ligne: number; motif: string }[];
}

/**
 * Lit un DQE collé depuis un tableur : une ligne par poste, colonnes
 * séparées par des tabulations (copier d'Excel) ou des points-virgules,
 * dans l'ordre DÉSIGNATION · UNITÉ · QUANTITÉ · PRIX UNITAIRE. Une colonne de
 * numéro en tête (« 1.2 ») et une colonne de montant en queue sont tolérées
 * et ignorées. Les lignes d'en-tête, de titre ou de sous-total, sans
 * quantité lisible, sont écartées avec leur raison.
 */
export function lireCollage(texte: string): LectureCollage {
  const lignes: LigneCollee[] = [];
  const refus: LectureCollage["refus"] = [];
  texte.split(/\r?\n/).forEach((brute, i) => {
    const n = i + 1;
    if (brute.trim() === "") return;
    let cols = (brute.includes("\t") ? brute.split("\t") : brute.split(";")).map((c) => c.trim());
    while (cols.length > 0 && cols.at(-1) === "") cols.pop();
    // Numéro de poste en tête : « 1 », « 1.2 », « A.3 ».
    if (cols.length >= 5 && /^[A-Za-z]?\d+([.-]\d+)*$/.test(cols[0])) cols = cols.slice(1);
    if (cols.length < 4) {
      refus.push({ ligne: n, motif: "moins de quatre colonnes (désignation, unité, quantité, prix unitaire)" });
      return;
    }
    const [designation, uniteTexte, quantiteTexte, prixTexte] = cols;
    const unite = lireUnite(uniteTexte);
    const quantite = lireQuantite(quantiteTexte);
    const prix = lireFrancs(prixTexte);
    if (unite === null) return refus.push({ ligne: n, motif: `unité « ${uniteTexte} » inconnue` });
    if (quantite === null) return refus.push({ ligne: n, motif: `quantité « ${quantiteTexte} » illisible` });
    if (prix === null) return refus.push({ ligne: n, motif: `prix unitaire « ${prixTexte} » illisible` });
    if (designation.length < 2 || designation.length > 300) return refus.push({ ligne: n, motif: "désignation vide ou trop longue" });
    if (quantite > QUANTITE_MAX_MILLIEMES || prix > PRIX_UNITAIRE_MAX) return refus.push({ ligne: n, motif: "quantité ou prix hors bornes" });
    lignes.push({ ligne: n, designation, unite, quantiteMilliemes: quantite, prixUnitaire: prix });
  });
  return { lignes, refus };
}

/** Affiche une quantité en millièmes : « 12,5 », « 1 254,3 », « 3 ». */
export function fmtQuantite(milliemes: number): string {
  const entier = new Intl.NumberFormat("fr-FR").format(Math.trunc(milliemes / 1_000));
  const decimales = String(milliemes % 1_000).padStart(3, "0").replace(/0+$/, "");
  return decimales ? `${entier},${decimales}` : entier;
}
