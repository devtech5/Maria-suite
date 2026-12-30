import type { CodeJournal, Ecriture, LigneEcriture } from "@/lib/comptabilite/ecritures";
import { divideMoney, rateOf } from "@/lib/money";
import { BAREME_CI } from "@/modules/personnes/paie";
import { jourDecompte, joursDecomptes, joursEntre, type OptionsDecompte } from "@/modules/presences/calcul";

/**
 * Paie : règles pures, sans base ni React.
 *
 * Le barème n'est plus figé dans le code : chaque entreprise le porte, et un
 * responsable atteste l'avoir vérifié auprès de la CNPS et de la DGI avant que
 * le premier bulletin puisse être émis. Les valeurs par défaut sont celles du
 * moteur de démonstration — elles ne valent rien tant que personne ne les a
 * confrontées à un bulletin réel.
 *
 * Tous les taux en points de base (630 = 6,30 %), tous les montants en francs
 * entiers. La cascade : brut − cotisations salariales − impôt + indemnités non
 * imposables − retenues = net.
 */

export interface TrancheImpot {
  /** Le taux s'applique à la part du revenu imposable AU-DESSUS de ce seuil. */
  seuil: number;
  tauxBp: number;
}

export interface BaremePaie {
  cnpsRetraiteSalarieBp: number;
  cnpsRetraitePatronalBp: number;
  /** Plafond mensuel de l'assiette retraite. */
  cnpsPlafondMensuel: number;
  prestationsFamilialesBp: number;
  accidentTravailBp: number;
  /** Barème progressif de l'impôt sur salaire, par tranches marginales. */
  tranchesImpot: TrancheImpot[];

  // Les champs suivants sont venus avec le bulletin ivoirien de référence
  // (MARIA GROUP, novembre 2026). Absents d'un barème enregistré avant eux,
  // ils gardent l'ancien calcul : pas de plafond, pas de CMU, pas de taxe.

  /** Plafond mensuel de l'assiette des prestations familiales et de l'accident du travail (75 000 F). */
  plafondPrestationsMensuel?: number;
  /** Couverture maladie universelle : forfait mensuel retenu au salarié, et part de l'employeur. */
  cmuSalarie?: number;
  cmuPatronal?: number;
  /**
   * ITS (réforme 2024) : le barème frappe le brut imposable, sans déduire la
   * retraite. Faux ou absent : ancien calcul, sur le brut moins la retraite.
   */
  impotSurBrut?: boolean;
  /** RICF : réduction d'impôt par demi-part au-delà de la première part (5 500 F), 5 parts au plus. */
  reductionParDemiPart?: number;
  /** Taxes de l'employeur sur le brut imposable, versées à la DGI avec l'ITS. */
  contributionEmployeurBp?: number;
  taxeApprentissageBp?: number;
  formationContinueBp?: number;
}

/**
 * Barème ivoirien, tel que l'applique le bulletin réel de MARIA GROUP de
 * novembre 2026 (contrôlé au franc près, voir les tests) : ITS de la réforme
 * 2024 sur le brut imposable, RICF, CMU au forfait, prestations familiales et
 * accident du travail plafonnés à 75 000 F, taxes de l'employeur. Reste à
 * attester par un responsable avant le premier bulletin.
 */
export const BAREME_ITS_2024: BaremePaie = {
  cnpsRetraiteSalarieBp: BAREME_CI.cnpsRetraiteSalarieBp,
  cnpsRetraitePatronalBp: BAREME_CI.cnpsRetraitePatronalBp,
  cnpsPlafondMensuel: BAREME_CI.cnpsPlafondMensuel,
  prestationsFamilialesBp: BAREME_CI.prestationsFamilialesBp,
  accidentTravailBp: BAREME_CI.accidentTravailBp,
  tranchesImpot: [
    { seuil: 75_000, tauxBp: 1_600 },
    { seuil: 240_000, tauxBp: 2_100 },
    { seuil: 800_000, tauxBp: 2_400 },
    { seuil: 2_400_000, tauxBp: 2_800 },
    { seuil: 8_000_000, tauxBp: 3_200 },
  ],
  plafondPrestationsMensuel: 75_000,
  cmuSalarie: 500,
  cmuPatronal: 500,
  impotSurBrut: true,
  reductionParDemiPart: 5_500,
  contributionEmployeurBp: 120,
  taxeApprentissageBp: 40,
  formationContinueBp: 120,
};

/** Barème de départ d'une entreprise qui n'en a pas encore enregistré. */
export const BAREME_PAR_DEFAUT: BaremePaie = BAREME_ITS_2024;

/** Contrôle d'un barème saisi : rend le motif du refus, ou `null`. */
export function refusBareme(b: BaremePaie): string | null {
  const taux = [b.cnpsRetraiteSalarieBp, b.cnpsRetraitePatronalBp, b.prestationsFamilialesBp, b.accidentTravailBp];
  const taxes = [b.contributionEmployeurBp, b.taxeApprentissageBp, b.formationContinueBp].filter((t) => t !== undefined);
  if ([...taux, ...taxes].some((t) => !Number.isInteger(t) || t < 0 || t > 5_000)) return "Un taux de cotisation doit être compris entre 0 et 50 %.";
  if (!Number.isInteger(b.cnpsPlafondMensuel) || b.cnpsPlafondMensuel <= 0) return "Le plafond CNPS doit être un montant positif.";
  if (b.plafondPrestationsMensuel !== undefined && (!Number.isInteger(b.plafondPrestationsMensuel) || b.plafondPrestationsMensuel <= 0)) {
    return "Le plafond des prestations familiales doit être un montant positif.";
  }
  const forfaits = [b.cmuSalarie, b.cmuPatronal, b.reductionParDemiPart].filter((t) => t !== undefined);
  if (forfaits.some((f) => !Number.isInteger(f) || f < 0)) return "La CMU et la réduction d'impôt sont des montants entiers positifs.";
  if (b.tranchesImpot.some((t) => !Number.isInteger(t.seuil) || t.seuil < 0 || !Number.isInteger(t.tauxBp) || t.tauxBp < 0 || t.tauxBp > 6_000)) {
    return "Chaque tranche d'impôt porte un seuil positif et un taux entre 0 et 60 %.";
  }
  const seuils = b.tranchesImpot.map((t) => t.seuil);
  if (new Set(seuils).size !== seuils.length) return "Deux tranches d'impôt ont le même seuil.";
  return null;
}

/**
 * Impôt progressif par tranches marginales : chaque taux ne frappe que la part
 * du revenu comprise entre son seuil et le seuil suivant.
 */
export function impotProgressif(base: number, tranches: readonly TrancheImpot[]): number {
  if (base <= 0) return 0;
  const triees = [...tranches].sort((a, b) => a.seuil - b.seuil);
  let impot = 0;
  for (let i = 0; i < triees.length; i++) {
    const bas = triees[i].seuil;
    const haut = triees[i + 1]?.seuil ?? Infinity;
    if (base <= bas) break;
    impot += rateOf(Math.min(base, haut) - bas, triees[i].tauxBp);
  }
  return impot;
}

export interface ElementsVariables {
  salaireBase: number;
  /** Part du salaire de base non due : jours hors contrat, sans solde, absences. */
  retenueAbsence?: number;
  /** Primes et heures supplémentaires : soumises à cotisations et à l'impôt. */
  primesImposables: number;
  /** Indemnités de transport, de panier : ni cotisées ni imposées, dans les limites légales. */
  indemnitesNonImposables: number;
  /** Retenues sur le net : remboursement d'avance, de prêt, cantine. */
  retenuesDiverses: number;
  /**
   * Rappel de salaire : ce qu'un mois validé aurait dû payer et n'a pas payé
   * (augmentation rétroactive, prime oubliée). Négatif, il reprend un
   * trop-perçu. Cotisé et imposé avec le brut du mois où il est versé.
   */
  rappel?: number;
  /** Parts du quotient familial, en dixièmes : 10 = 1 part, 15 = 1,5. Absent : 1 part. */
  partsFiscales?: number;
}

export interface CalculBulletin {
  brut: number;
  assietteCnps: number;
  cnpsSalarie: number;
  baseImposable: number;
  /** Impôt du barème, avant la réduction pour charges de famille. */
  impotBrut: number;
  /** Réduction d'impôt pour charges de famille (RICF). */
  ricf: number;
  /** Impôt retenu : impôt brut moins RICF. */
  impot: number;
  cmuSalarie: number;
  net: number;
  cnpsPatronal: number;
  /** Assiette plafonnée des prestations familiales et de l'accident du travail. */
  assiettePrestations: number;
  prestationsFamiliales: number;
  accidentTravail: number;
  cmuPatronal: number;
  /** Cotisations sociales de l'employeur : retraite, prestations, accident, CMU. */
  chargesPatronales: number;
  contributionEmployeur: number;
  taxeApprentissage: number;
  formationContinue: number;
  /** Taxes de l'employeur versées à la DGI : contribution, apprentissage, formation continue. */
  taxesEmployeur: number;
  /** Ce que l'employeur débourse : brut, indemnités, charges et taxes patronales. */
  coutTotal: number;
}

/** Réduction pour charges de famille : par demi-part au-delà de la première, 5 parts au plus. */
export function reductionChargesFamille(partsFiscales: number, parDemiPart: number): number {
  const parts = Math.min(Math.max(partsFiscales, 10), 50);
  return Math.floor((parts - 10) / 5) * parDemiPart;
}

/**
 * Parts du quotient familial (en dixièmes) d'après le dossier : 1 part seul,
 * 2 parts marié, une demi-part par enfant à charge, une demi-part de plus au
 * parent seul qui élève un enfant ; 5 parts au plus. Règle usuelle de la DGI,
 * à contrôler pour un cas particulier (veuvage, enfant majeur étudiant…).
 */
export function partsFiscalesDe(situationFamiliale: string | null, enfantsACharge: number | null): number {
  const enfants = Math.max(0, enfantsACharge ?? 0);
  const marie = situationFamiliale === "marie";
  let parts = marie ? 20 : 10;
  if (enfants > 0) parts += (marie ? 0 : 5) + 5 * enfants;
  return Math.min(parts, 50);
}

/** « 1 part », « 2,5 parts ». */
export function libelleParts(partsFiscales: number): string {
  const n = partsFiscales / 10;
  return `${String(n).replace(".", ",")} part${n > 1 ? "s" : ""}`;
}

/** Ce qui se retient sur un brut : cotisations du salarié, impôt après RICF, CMU. */
function retenuesSalariales(brut: number, partsFiscales: number, b: BaremePaie) {
  const assietteCnps = Math.min(brut, b.cnpsPlafondMensuel);
  const cnpsSalarie = rateOf(assietteCnps, b.cnpsRetraiteSalarieBp);
  const baseImposable = b.impotSurBrut ? brut : brut - cnpsSalarie;
  const impotBrut = impotProgressif(baseImposable, b.tranchesImpot);
  const ricf = Math.min(impotBrut, reductionChargesFamille(partsFiscales, b.reductionParDemiPart ?? 0));
  // La CMU est due pour un mois travaillé ; un bulletin à zéro n'en porte pas.
  const cmuSalarie = brut > 0 ? (b.cmuSalarie ?? 0) : 0;
  return { assietteCnps, cnpsSalarie, baseImposable, impotBrut, ricf, impot: impotBrut - ricf, cmuSalarie };
}

/** Au-delà, un salaire mensuel est une faute de frappe, et le calcul sortirait des entiers sûrs. */
const BRUT_MAX = 100_000_000_000;

/**
 * Le salaire de base brut qui donne EXACTEMENT ce net, pour un mois complet
 * sans prime ni retenue. L'inverse de `calculerBulletinPaie`.
 *
 * Aucun arrondi à choisir : un franc de brut en plus ajoute au plus un franc
 * de net (cotisation et impôt ne baissent jamais quand le brut monte). Le net
 * ne saute donc aucune valeur en montant, et la recherche s'arrête sur le net
 * demandé, au franc près. Quand plusieurs bruts voisins donnent le même net,
 * on garde le plus petit.
 */
export function brutPourNet(net: number, b: BaremePaie, partsFiscales = 10): number {
  if (!Number.isInteger(net) || net <= 0) throw new Error("Le salaire net convenu est un montant supérieur à zéro.");
  const netDe = (brut: number) => {
    const r = retenuesSalariales(brut, partsFiscales, b);
    return brut - r.cnpsSalarie - r.impot - r.cmuSalarie;
  };
  // `bas` donne toujours moins que le net voulu, `haut` au moins autant.
  let bas = 0;
  let haut = net;
  while (netDe(haut) < net) {
    bas = haut;
    haut *= 2;
    if (haut > BRUT_MAX) throw new Error("Aucun salaire brut ne donne ce net avec le barème de paie : vérifiez le montant et le barème.");
  }
  while (haut - bas > 1) {
    const milieu = Math.floor((bas + haut) / 2);
    if (netDe(milieu) < net) bas = milieu;
    else haut = milieu;
  }
  // Les arrondis font osciller le net d'un franc : un brut un peu plus bas peut convenir.
  for (let brut = Math.max(1, haut - 50); brut < haut; brut++) if (netDe(brut) === net) return brut;
  return haut;
}

/** Salaire convenu avec le collaborateur : un brut, ou un net garanti dont le brut se déduit. */
export type ModeSalaire = "brut" | "net";

/**
 * Salaire de base à porter sur la fiche et sur les bulletins. Un net convenu
 * fait foi : le brut se recalcule sur le barème et les parts du moment.
 */
export function salaireBaseDe(s: { salaireBase: number; netConvenu: number | null }, b: BaremePaie, partsFiscales: number): number {
  return s.netConvenu === null ? s.salaireBase : brutPourNet(s.netConvenu, b, partsFiscales);
}

/**
 * Bulletin d'un collaborateur. L'assiette retraite est plafonnée, comme celle
 * des prestations familiales et de l'accident du travail quand le barème porte
 * leur plafond.
 */
export function calculerBulletinPaie(e: ElementsVariables, b: BaremePaie): CalculBulletin {
  const retenueAbsence = e.retenueAbsence ?? 0;
  for (const v of [e.salaireBase, retenueAbsence, e.primesImposables, e.indemnitesNonImposables, e.retenuesDiverses]) {
    if (!Number.isInteger(v) || v < 0) throw new Error("Les éléments de paie sont des montants entiers positifs.");
  }
  if (retenueAbsence > e.salaireBase) throw new Error("La retenue pour absence dépasse le salaire de base.");
  const rappel = e.rappel ?? 0;
  if (!Number.isInteger(rappel)) throw new Error("Le rappel est un montant entier.");
  const brut = e.salaireBase - retenueAbsence + e.primesImposables + rappel;
  if (brut < 0) throw new Error("Le trop-perçu à reprendre dépasse le salaire du mois : étalez-le sur plusieurs paies.");
  const partsFiscales = e.partsFiscales ?? 10;
  if (!Number.isInteger(partsFiscales) || partsFiscales < 10 || partsFiscales % 5 !== 0) throw new Error("Les parts fiscales vont de demi-part en demi-part, à partir d'une part.");
  const { assietteCnps, cnpsSalarie, baseImposable, impotBrut, ricf, impot, cmuSalarie } = retenuesSalariales(brut, partsFiscales, b);
  const cmuPatronal = brut > 0 ? (b.cmuPatronal ?? 0) : 0;
  const net = brut - cnpsSalarie - cmuSalarie - impot + e.indemnitesNonImposables - e.retenuesDiverses;
  if (net < 0) throw new Error("Les retenues dépassent ce qui revient au collaborateur : le net serait négatif.");
  const cnpsPatronal = rateOf(assietteCnps, b.cnpsRetraitePatronalBp);
  const assiettePrestations = b.plafondPrestationsMensuel !== undefined ? Math.min(brut, b.plafondPrestationsMensuel) : brut;
  const prestationsFamiliales = rateOf(assiettePrestations, b.prestationsFamilialesBp);
  const accidentTravail = rateOf(assiettePrestations, b.accidentTravailBp);
  const chargesPatronales = cnpsPatronal + prestationsFamiliales + accidentTravail + cmuPatronal;
  const contributionEmployeur = rateOf(brut, b.contributionEmployeurBp ?? 0);
  const taxeApprentissage = rateOf(brut, b.taxeApprentissageBp ?? 0);
  const formationContinue = rateOf(brut, b.formationContinueBp ?? 0);
  const taxesEmployeur = contributionEmployeur + taxeApprentissage + formationContinue;
  return {
    brut,
    assietteCnps,
    cnpsSalarie,
    baseImposable,
    impotBrut,
    ricf,
    impot,
    cmuSalarie,
    net,
    cnpsPatronal,
    assiettePrestations,
    prestationsFamiliales,
    accidentTravail,
    cmuPatronal,
    chargesPatronales,
    contributionEmployeur,
    taxeApprentissage,
    formationContinue,
    taxesEmployeur,
    coutTotal: brut + e.indemnitesNonImposables + chargesPatronales + taxesEmployeur,
  };
}

export interface TotauxPaie {
  brut: number;
  indemnites: number;
  retenues: number;
  cnpsSalarie: number;
  cmuSalarie: number;
  impot: number;
  net: number;
  chargesPatronales: number;
  /** Contribution employeur, taxe d'apprentissage, formation continue : à la DGI avec l'impôt. */
  taxesEmployeur: number;
  /** Tout ce qui part à la CNPS : parts salariale et patronale, prestations, accident, CMU. */
  totalCnps: number;
}

type CalculTotalisable = Pick<CalculBulletin, "brut" | "cnpsSalarie" | "cmuSalarie" | "impot" | "net" | "chargesPatronales" | "taxesEmployeur">;

export function totaliser(bulletins: readonly (CalculTotalisable & { indemnitesNonImposables: number; retenuesDiverses: number })[]): TotauxPaie {
  const s = (f: (b: (typeof bulletins)[number]) => number) => bulletins.reduce((t, b) => t + f(b), 0);
  return {
    brut: s((b) => b.brut),
    indemnites: s((b) => b.indemnitesNonImposables),
    retenues: s((b) => b.retenuesDiverses),
    cnpsSalarie: s((b) => b.cnpsSalarie),
    cmuSalarie: s((b) => b.cmuSalarie),
    impot: s((b) => b.impot),
    net: s((b) => b.net),
    chargesPatronales: s((b) => b.chargesPatronales),
    taxesEmployeur: s((b) => b.taxesEmployeur),
    totalCnps: s((b) => b.cnpsSalarie + b.cmuSalarie + b.chargesPatronales),
  };
}

const C = {
  salaires: { numero: "661", libelle: "Rémunérations directes versées au personnel" },
  indemnites: { numero: "663", libelle: "Indemnités forfaitaires versées au personnel" },
  chargesSociales: { numero: "664", libelle: "Charges sociales" },
  taxesSalaires: { numero: "6413", libelle: "Taxes sur appointements et salaires" },
  remunerationsDues: { numero: "422", libelle: "Personnel, rémunérations dues" },
  avances: { numero: "4251", libelle: "Personnel, avances" },
  cnps: { numero: "431", libelle: "Sécurité sociale (CNPS)" },
  impot: { numero: "447", libelle: "État, impôts retenus à la source" },
} as const;
const ligne = (c: { numero: string; libelle: string }, debit: number, credit: number): LigneEcriture => ({ compte: c.numero, libelleCompte: c.libelle, debit, credit });

/**
 * Écriture de paie du mois, au journal des opérations diverses.
 *
 *   661 Salaires bruts            débit   brut
 *   663 Indemnités                débit   indemnités non imposables
 *   664 Charges sociales          débit   part patronale (CNPS, CMU)
 *   6413 Taxes sur salaires       débit   contribution employeur, apprentissage, FPC
 *   431 CNPS                      crédit  parts salariale et patronale, CMU
 *   447 Impôt retenu              crédit  ITS et taxes de l'employeur
 *   4251 Avances                  crédit  retenues diverses
 *   422 Rémunérations dues        crédit  net à payer
 */
export function ecriturePaie(p: { mois: string; date: string; totaux: TotauxPaie; salaries: number }): Ecriture {
  const t = p.totaux;
  const lignes = [
    ligne(C.salaires, t.brut, 0),
    ...(t.indemnites ? [ligne(C.indemnites, t.indemnites, 0)] : []),
    ...(t.chargesPatronales ? [ligne(C.chargesSociales, t.chargesPatronales, 0)] : []),
    ...(t.taxesEmployeur ? [ligne(C.taxesSalaires, t.taxesEmployeur, 0)] : []),
    ...(t.totalCnps ? [ligne(C.cnps, 0, t.totalCnps)] : []),
    ...(t.impot + t.taxesEmployeur ? [ligne(C.impot, 0, t.impot + t.taxesEmployeur)] : []),
    ...(t.retenues ? [ligne(C.avances, 0, t.retenues)] : []),
    ligne(C.remunerationsDues, 0, t.net),
  ];
  const debit = lignes.reduce((s, l) => s + l.debit, 0);
  const credit = lignes.reduce((s, l) => s + l.credit, 0);
  if (debit !== credit) throw new Error(`Écriture de paie déséquilibrée : ${debit} contre ${credit}.`);
  return { journal: "OD", date: p.date, piece: `PAIE-${p.mois}`, libelle: `Paie de ${libelleMois(p.mois)} — ${p.salaries} collaborateur${p.salaries > 1 ? "s" : ""}`, lignes };
}

/** Versement d'un salaire : la dette envers le collaborateur s'éteint. */
export function ecriturePaiementSalaire(v: {
  piece: string;
  date: string;
  salarie: string;
  montant: number;
  tresorerie: { numero: string; libelle: string; journal: CodeJournal };
}): Ecriture {
  if (!Number.isInteger(v.montant) || v.montant <= 0) throw new Error("Montant invalide.");
  return {
    journal: v.tresorerie.journal,
    date: v.date,
    piece: v.piece,
    libelle: `Salaire — ${v.salarie}`,
    lignes: [ligne(C.remunerationsDues, v.montant, 0), ligne(v.tresorerie, 0, v.montant)],
  };
}

/** Versement à un organisme : la CNPS (431) ou le Trésor pour l'impôt retenu (447). */
export function ecritureVersement(v: {
  organisme: "cnps" | "impot";
  piece: string;
  date: string;
  mois: string;
  montant: number;
  tresorerie: { numero: string; libelle: string; journal: CodeJournal };
}): Ecriture {
  if (!Number.isInteger(v.montant) || v.montant <= 0) throw new Error("Rien à verser.");
  const compte = v.organisme === "cnps" ? C.cnps : C.impot;
  return {
    journal: v.tresorerie.journal,
    date: v.date,
    piece: v.piece,
    libelle: `${v.organisme === "cnps" ? "Cotisations CNPS" : "Impôt sur salaires"} de ${libelleMois(v.mois)}`,
    lignes: [ligne(compte, v.montant, 0), ligne(v.tresorerie, 0, v.montant)],
  };
}

// ------------------------------------------------------------------ absences

/**
 * Jours payés ou non : la paie se cale sur le même décompte que les congés
 * (jours ouvrables ou ouvrés, fériés exclus, réglés dans Présences). Un mois
 * compte ses jours décomptables ; un collaborateur entré le 15, parti le 10 ou en
 * congé sans solde ne touche que la part de son salaire de base qui
 * correspond aux jours dus. Tout en CENTIÈMES de jour, comme les congés.
 *
 * Les autres natures d'absence (maladie, maternité, événement familial) ne
 * retiennent rien d'elles-mêmes : leur maintien de salaire dépend de
 * l'ancienneté et de la convention, et se règle à la main sur le bulletin.
 */
export interface PeriodeAbsence {
  debut: string;
  fin: string;
  /** Part l'après-midi du premier jour. */
  debutDemi: boolean;
  /** Rentre l'après-midi du dernier jour. */
  finDemi: boolean;
}

export interface CongeDuMois extends PeriodeAbsence {
  employeeId: string;
  nature: "paye" | "sans_solde";
}

/** Ce que Présences sait du mois, lu une fois pour toute la paie. */
export interface ContexteAbsences {
  options: OptionsDecompte;
  /** Congés ACCORDÉS qui touchent le mois, payés et sans solde. */
  conges: readonly CongeDuMois[];
  /** Solde de congés payés de chaque collaborateur à la fin du mois, en centièmes. */
  soldes: ReadonlyMap<string, number>;
}

export interface AbsencesDuMois {
  /** Jours décomptables du mois : la base du prorata. */
  joursMois: number;
  /** Jours avant l'embauche ou après le terme du contrat. */
  joursHorsContrat: number;
  /** Jours de congé sans solde accordés. */
  joursSansSolde: number;
  /** Jours de congé payé accordés : sans effet sur le salaire, imprimés sur le bulletin. */
  congesPris: number;
  /** Solde de congés payés en fin de mois ; `null` si Présences ne le connaît pas. */
  soldeConges: number | null;
}

/** Premier et dernier jour d'un mois `AAAA-MM`. */
export function bornesMois(mois: string): { debut: string; fin: string } {
  return { debut: `${mois}-01`, fin: finDeMois(mois) };
}

/**
 * Jours décomptés d'une absence, rognée aux bornes données. Une demi-journée
 * ne vaut qu'au bord réel de l'absence : un congé du 28 au 3 qui part
 * l'après-midi du 28 ne retire pas une demi-journée au 1er du mois suivant.
 */
function joursDansBornes(a: PeriodeAbsence, debut: string, fin: string, o: OptionsDecompte): number {
  const d = a.debut > debut ? a.debut : debut;
  const f = a.fin < fin ? a.fin : fin;
  if (f < d) return 0;
  return joursDecomptes(d, f, o, { debut: a.debutDemi && d === a.debut, fin: a.finDemi && f === a.fin });
}

export function absencesDuMois(mois: string, salarie: { id: string; debut: string; fin: string | null }, ctx: ContexteAbsences): AbsencesDuMois {
  const bornes = bornesMois(mois);
  const jours = joursEntre(bornes.debut, bornes.fin).filter((j) => jourDecompte(j, ctx.options));
  const joursMois = jours.length * 100;
  const joursHorsContrat = jours.filter((j) => j < salarie.debut || (salarie.fin !== null && j > salarie.fin)).length * 100;

  // Les congés ne comptent que pendant le contrat : le hors-contrat est déjà retenu.
  const debut = salarie.debut > bornes.debut ? salarie.debut : bornes.debut;
  const fin = salarie.fin !== null && salarie.fin < bornes.fin ? salarie.fin : bornes.fin;
  const siens = ctx.conges.filter((c) => c.employeeId === salarie.id);
  const somme = (nature: CongeDuMois["nature"]) => siens.filter((c) => c.nature === nature).reduce((t, c) => t + joursDansBornes(c, debut, fin, ctx.options), 0);

  return {
    joursMois,
    joursHorsContrat,
    joursSansSolde: Math.min(somme("sans_solde"), joursMois - joursHorsContrat),
    congesPris: somme("paye"),
    soldeConges: ctx.soldes.get(salarie.id) ?? null,
  };
}

/**
 * Part du salaire de base retenue pour `joursNonPayes` sur `joursMois`. Tout
 * le mois non payé retient tout le salaire, au franc près.
 */
export function retenueAbsence(salaireBase: number, joursNonPayes: number, joursMois: number): number {
  if (joursMois <= 0 || joursNonPayes <= 0) return 0;
  if (joursNonPayes >= joursMois) return salaireBase;
  return divideMoney(salaireBase * joursNonPayes, joursMois);
}

// ------------------------------------------------------------------ rappels

/** Un bulletin déjà validé, tel que le rappel le relit. */
export interface BulletinPasse {
  mois: string;
  salaireBase: number;
  retenueAbsence: number;
}

/**
 * Rappel après une augmentation rétroactive : pour chaque mois validé, l'écart
 * entre le nouveau salaire et celui payé, au prorata des jours payés ce
 * mois-là (un mois à moitié absent ne rappelle que la moitié de l'écart).
 * Un nouveau salaire plus bas donne un rappel négatif : un trop-perçu.
 */
export function rappelRetroactif(passes: readonly BulletinPasse[], nouveauSalaire: number): { montant: number; mois: string[]; libelle: string } {
  if (!Number.isInteger(nouveauSalaire) || nouveauSalaire < 0) throw new Error("Le nouveau salaire est un montant entier positif.");
  const concernes = [...passes].sort((a, b) => a.mois.localeCompare(b.mois)).filter((b) => b.salaireBase !== nouveauSalaire);
  let montant = 0;
  for (const b of concernes) {
    const ecart = nouveauSalaire - b.salaireBase;
    montant += b.salaireBase > 0 ? divideMoney(ecart * (b.salaireBase - b.retenueAbsence), b.salaireBase) : ecart;
  }
  const mois = concernes.map((b) => b.mois);
  return { montant, mois, libelle: mois.length ? libelleRappel(mois[0], mois[mois.length - 1]) : "" };
}

/** « Rappel de salaire de mars 2026 », « … d'avril à septembre 2026 ». */
export function libelleRappel(du: string, au: string): string {
  const de = (mot: string) => (/^[aeiouâ]/.test(mot) ? `d'${mot}` : `de ${mot}`);
  if (du === au) return `Rappel de salaire ${de(libelleMois(du))}`;
  const memeAnnee = du.slice(0, 4) === au.slice(0, 4);
  return `Rappel de salaire ${de(memeAnnee ? MOIS[Number(du.slice(5, 7)) - 1] : libelleMois(du))} à ${libelleMois(au)}`;
}

// ------------------------------------------------------------------ périodes

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

export function moisValide(mois: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(mois);
}

export function libelleMois(mois: string): string {
  const [a, m] = mois.split("-");
  return `${MOIS[Number(m) - 1]} ${a}`;
}

/** Dernier jour du mois : la date de l'écriture de paie. */
export function finDeMois(mois: string): string {
  const [a, m] = mois.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

/**
 * Échéance des déclarations du mois : le 15 du mois suivant. Date indicative,
 * à confirmer selon l'effectif et le régime de l'entreprise.
 */
export function echeanceDeclarations(mois: string): string {
  const [a, m] = mois.split("-").map(Number);
  return new Date(Date.UTC(a, m, 15)).toISOString().slice(0, 10);
}

export function moisCourant(date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

// ------------------------------------------------- annulation et réédition

/** Montants figés d'un bulletin, tels qu'il les porte en base. */
export interface MontantsBulletin {
  brut: number;
  indemnitesNonImposables: number;
  retenuesDiverses: number;
  cnpsSalarie: number;
  cmuSalarie: number;
  impot: number;
  net: number;
  cnpsPatronal: number;
  prestationsFamiliales: number;
  accidentTravail: number;
  cmuPatronal: number;
  contributionEmployeur: number;
  taxeApprentissage: number;
  formationContinue: number;
}

/** Cotisations sociales de l'employeur portées par un bulletin. */
export function chargesPatronalesDe(b: Pick<MontantsBulletin, "cnpsPatronal" | "prestationsFamiliales" | "accidentTravail" | "cmuPatronal">): number {
  return b.cnpsPatronal + b.prestationsFamiliales + b.accidentTravail + b.cmuPatronal;
}

/** Taxes de l'employeur portées par un bulletin. */
export function taxesEmployeurDe(b: Pick<MontantsBulletin, "contributionEmployeur" | "taxeApprentissage" | "formationContinue">): number {
  return b.contributionEmployeur + b.taxeApprentissage + b.formationContinue;
}

/** La part d'un bulletin dans l'écriture et les totaux de la paie du mois. */
export function totauxDuBulletin(b: MontantsBulletin): TotauxPaie {
  const chargesPatronales = chargesPatronalesDe(b);
  return {
    brut: b.brut,
    indemnites: b.indemnitesNonImposables,
    retenues: b.retenuesDiverses,
    cnpsSalarie: b.cnpsSalarie,
    cmuSalarie: b.cmuSalarie,
    impot: b.impot,
    net: b.net,
    chargesPatronales,
    taxesEmployeur: taxesEmployeurDe(b),
    totalCnps: b.cnpsSalarie + b.cmuSalarie + chargesPatronales,
  };
}

/** Montants calculés, tels qu'ils s'enregistrent sur le bulletin. */
export function colonnesCalculees(c: CalculBulletin) {
  return {
    brut: c.brut,
    cnpsSalarie: c.cnpsSalarie,
    baseImposable: c.baseImposable,
    impotBrut: c.impotBrut,
    ricf: c.ricf,
    impot: c.impot,
    cmuSalarie: c.cmuSalarie,
    net: c.net,
    cnpsPatronal: c.cnpsPatronal,
    prestationsFamiliales: c.prestationsFamiliales,
    accidentTravail: c.accidentTravail,
    cmuPatronal: c.cmuPatronal,
    contributionEmployeur: c.contributionEmployeur,
    taxeApprentissage: c.taxeApprentissage,
    formationContinue: c.formationContinue,
    coutTotal: c.coutTotal,
  };
}

/**
 * Date d'une correction de paie : le jour, mais jamais avant la fin du mois
 * de paie, date de l'écriture qu'elle corrige.
 */
export function dateCorrectionPaie(mois: string, aujourdhui: string): string {
  const fin = finDeMois(mois);
  return aujourdhui > fin ? aujourdhui : fin;
}

/**
 * Peut-on annuler ce bulletin ? Rend le motif du refus, ou `null`.
 *
 * Seul un bulletin VALIDÉ s'annule (en préparation, il se modifie ou se
 * retire). Une fois la CNPS ou l'impôt du mois versés, les montants déclarés
 * ne bougent plus : l'erreur se corrige par un rappel le mois suivant.
 */
export function refusAnnulationBulletin(
  b: { numero: string | null; annuleLe: Date | null },
  periode: { statut: string; cnpsVerseeLe: string | null; impotVerseLe: string | null },
  motif: string,
): string | null {
  if (periode.statut !== "validee" || !b.numero) return "Ce bulletin n'est pas validé : modifiez-le ou retirez-le de la paie en préparation.";
  if (b.annuleLe) return "Ce bulletin est déjà annulé.";
  if (periode.cnpsVerseeLe || periode.impotVerseLe) {
    return "La CNPS ou l'impôt de ce mois sont déjà versés : les montants déclarés ne bougent plus. Corrigez par un rappel sur la paie du mois suivant.";
  }
  if (motif.trim().length < 3) return "Indiquez le motif de l'annulation : il figure sur le bulletin annulé.";
  return null;
}

/**
 * Ce que la session peut faire d'un bulletin. Même calcul pour l'écran et l'action.
 *
 * En préparation : modifier les éléments, retirer de la paie (qui prépare,
 * ou qui administre les bulletins). Validé : annuler, ou modifier — c'est-à-dire
 * annuler et rééditer sous un nouveau numéro —, pour qui administre les
 * bulletins, tant que la CNPS et l'impôt du mois ne sont pas versés.
 * Un bulletin numéroté ne se supprime jamais.
 */
export function gestesBulletin(
  b: { valide: boolean; annule: boolean },
  periode: { versee: boolean },
  droits: { preparer: boolean; administrer: boolean },
): { modifier: boolean; supprimer: boolean; annuler: boolean } {
  const preparation = !b.valide;
  const corrigeable = b.valide && !b.annule && !periode.versee && droits.administrer;
  return {
    modifier: preparation ? droits.preparer || droits.administrer : corrigeable,
    supprimer: preparation && (droits.preparer || droits.administrer),
    annuler: corrigeable,
  };
}

// ------------------------------------------------------ lignes du bulletin

/**
 * Ligne libre d'un bulletin : une prime, une indemnité ou une retenue
 * nommée (« Prime de rendement », « Indemnité de logement », « Avance sur
 * salaire »). Sa nature dit comment elle se traite :
 *
 *   · imposable      gain soumis aux cotisations et à l'ITS ;
 *   · non_imposable  gain hors cotisations et hors impôt (transport, panier) ;
 *   · retenue        retenue sur le net (avance, prêt, cantine).
 *
 * Les colonnes `primes_imposables`, `indemnites_non_imposables` et
 * `retenues_diverses` restent la somme de leurs lignes : le calcul, la
 * comptabilité et les déclarations ne lisent qu'elles.
 */
export interface LigneVariable {
  libelle: string;
  montant: number;
  nature: NatureLigne;
}

export const NATURES_LIGNE = {
  imposable: "Gain imposable",
  non_imposable: "Gain non imposable",
  retenue: "Retenue",
} as const;
export type NatureLigne = keyof typeof NATURES_LIGNE;

export const LIGNES_MAX = 20;

/** Contrôle des lignes saisies : rend le motif du refus, ou `null`. */
export function refusLignes(lignes: readonly LigneVariable[]): string | null {
  if (lignes.length > LIGNES_MAX) return `${LIGNES_MAX} lignes au plus sur un bulletin.`;
  for (const l of lignes) {
    if (!(l.nature in NATURES_LIGNE)) return "Nature de ligne inconnue.";
    const libelle = l.libelle.trim();
    if (libelle.length < 2 || libelle.length > 80) return "Chaque ligne porte un libellé de 2 à 80 caractères.";
    if (!Number.isInteger(l.montant) || l.montant <= 0) return `« ${libelle} » : montant supérieur à zéro.`;
  }
  return null;
}

/** Les trois sommes que le calcul lit, d'après les lignes. */
export function sommesLignes(lignes: readonly LigneVariable[]): { primesImposables: number; indemnitesNonImposables: number; retenuesDiverses: number } {
  const somme = (n: NatureLigne) => lignes.filter((l) => l.nature === n).reduce((t, l) => t + l.montant, 0);
  return { primesImposables: somme("imposable"), indemnitesNonImposables: somme("non_imposable"), retenuesDiverses: somme("retenue") };
}

/**
 * Lignes d'un bulletin pour l'affichage et la saisie : celles enregistrées,
 * ou, pour un bulletin d'avant les lignes libres, une ligne par somme.
 */
export function lignesDuBulletin(b: { lignes: LigneVariable[] | null; primesImposables: number; indemnitesNonImposables: number; retenuesDiverses: number }): LigneVariable[] {
  if (b.lignes) return b.lignes;
  return [
    ...(b.primesImposables ? [{ libelle: "Primes et heures supplémentaires", montant: b.primesImposables, nature: "imposable" as const }] : []),
    ...(b.indemnitesNonImposables ? [{ libelle: "Prime de transport", montant: b.indemnitesNonImposables, nature: "non_imposable" as const }] : []),
    ...(b.retenuesDiverses ? [{ libelle: "Retenues diverses", montant: b.retenuesDiverses, nature: "retenue" as const }] : []),
  ];
}

/** Parts fiscales saisies (« 2,5 ») en dixièmes ; NaN hors des demi-parts de 1 à 5. */
export function lireParts(saisie: string): number {
  const v = saisie.trim().replace(",", ".");
  if (!/^\d(\.[05])?$/.test(v)) return Number.NaN;
  const dixiemes = Math.round(Number(v) * 10);
  return dixiemes >= 10 && dixiemes <= 50 ? dixiemes : Number.NaN;
}
