import { divideMoney } from "@/lib/money";
import { FAMILLES_CHARGE, familleDuCompte, moisDe } from "@/modules/tresorerie/charges";

/**
 * Fiche de dépenses, fiche de caisse et leur synthèse : les deux feuilles que
 * la comptable tenait sur tableur, tirées des écritures. Règles pures, sans
 * base ni React.
 */

export const VUES_FICHES = { synthese: "Synthèse", depenses: "Fiche de dépenses", caisse: "Fiche de caisse" } as const;
export type VueFiches = keyof typeof VUES_FICHES;
export const vueFiches = (v: unknown): VueFiches => (typeof v === "string" && Object.hasOwn(VUES_FICHES, v) ? (v as VueFiches) : "synthese");

export interface LigneDepense {
  cle: string;
  date: string;
  /** Pièce dont les corrections se compensent (bon, dépense…) ; nulle : la ligne reste seule. */
  regroupement: string | null;
  numero: string;
  /** « Nature de dépense » : ce qui a été acheté ou payé. */
  nature: string;
  famille: string;
  montant: number;
  mode: string;
  /** Payée en espèces, depuis une caisse. */
  especes: boolean;
  /** Fournisseur ou référence de la pièce justificative. */
  piece: string;
  /** Preuve jointe dans l'application ; nul quand la pièce ne s'y joint pas (bulletin, facture, relevé). */
  preuve: boolean | null;
  beneficiaire: string;
  lien: string | null;
}

export interface LigneCaisse {
  cle: string;
  date: string;
  caisse: string;
  numero: string;
  designation: string;
  entree: number;
  sortie: number;
  /** Cette opération figure aussi à la fiche de dépenses. */
  depense: boolean;
  beneficiaire: string;
  /** Le bénéficiaire a signé le bon ou l'avance dans l'application. */
  signe: boolean;
  lien: string | null;
}

/** Famille d'une dépense d'après son compte de contrepartie : la charge, la dette soldée ou le bien acheté. */
export function familleDepense(compte: string): string {
  const charge = familleDuCompte(compte);
  if (charge) return FAMILLES_CHARGE[charge].libelle;
  if (compte.startsWith("2")) return "Équipements et immobilisations";
  if (compte.startsWith("40")) return "Factures fournisseurs";
  if (/^4[23]/.test(compte)) return FAMILLES_CHARGE.personnel.libelle;
  if (compte.startsWith("44")) return FAMILLES_CHARGE.impots.libelle;
  if (compte.startsWith("3")) return FAMILLES_CHARGE.marchandises.libelle;
  return "À classer";
}

/** Mode de paiement d'après le compte débité : « Espèces », le portefeuille (« Wave ») ou la banque. */
export function modePaiement(compte: string | null, connu: { nature: string; nom: string; etablissement: string | null } | null): string {
  if (connu?.nature === "caisse" || (!connu && compte?.startsWith("57"))) return "Espèces";
  if (connu) return connu.etablissement || connu.nom;
  if (compte?.startsWith("55")) return "Mobile money";
  return compte ? "Banque" : "Autre";
}

/**
 * Une pièce corrigée laisse trois écritures : l'originale, son annulation, la
 * nouvelle. La fiche n'en montre qu'une ligne, au montant net ; annulée le
 * même mois, la pièce disparaît. On ne compense qu'à l'intérieur d'un mois,
 * sans quoi un mois déjà imprimé changerait de total.
 */
export function compenserCorrections(lignes: readonly LigneDepense[]): LigneDepense[] {
  const gardees = new Map<string, LigneDepense>();
  for (const l of lignes) {
    const cle = l.regroupement ? `${l.regroupement}|${moisDe(l.date)}` : l.cle;
    const deja = gardees.get(cle);
    // La première date, mais le mode et la famille de la dernière écriture : la pièce telle qu'elle est.
    gardees.set(cle, deja ? { ...l, cle: deja.cle, numero: deja.numero, date: deja.date, montant: deja.montant + l.montant } : l);
  }
  return [...gardees.values()].filter((l) => l.montant !== 0);
}

export const totalDepenses = (lignes: readonly { montant: number }[]): number => lignes.reduce((s, l) => s + l.montant, 0);

/** Le solde après chaque opération, à partir de celui d'ouverture. */
export function avecSolde<L extends { entree: number; sortie: number }>(ouverture: number, lignes: readonly L[]): (L & { solde: number })[] {
  let solde = ouverture;
  return lignes.map((l) => ({ ...l, solde: (solde += l.entree - l.sortie) }));
}

export interface MoisSynthese {
  mois: string;
  depenses: number;
  entrees: number;
  sorties: number;
  /** Solde de la caisse au dernier jour du mois. */
  solde: number;
}

/** Une ligne par mois demandé, même sans opération : « rien dépensé » est une information. */
export function syntheseParMois(mois: readonly string[], ouverture: number, depenses: readonly LigneDepense[], caisse: readonly LigneCaisse[]): MoisSynthese[] {
  let solde = ouverture;
  return mois.map((m) => {
    const operations = caisse.filter((l) => moisDe(l.date) === m);
    const entrees = operations.reduce((s, l) => s + l.entree, 0);
    const sorties = operations.reduce((s, l) => s + l.sortie, 0);
    solde += entrees - sorties;
    return { mois: m, depenses: totalDepenses(depenses.filter((l) => moisDe(l.date) === m)), entrees, sorties, solde };
  });
}

export interface Repartition {
  libelle: string;
  nombre: number;
  montant: number;
  /** Points de base du total. */
  part: number;
}

/** Les dépenses réparties par mode ou par nature, la plus lourde d'abord. */
export function repartir(lignes: readonly LigneDepense[], par: "mode" | "famille"): Repartition[] {
  const total = totalDepenses(lignes);
  const groupes = new Map<string, { nombre: number; montant: number }>();
  for (const l of lignes) {
    const g = groupes.get(l[par]) ?? { nombre: 0, montant: 0 };
    groupes.set(l[par], { nombre: g.nombre + 1, montant: g.montant + l.montant });
  }
  return [...groupes]
    .map(([libelle, g]) => ({ libelle, ...g, part: total > 0 ? divideMoney(g.montant * 10_000, total) : 0 }))
    .sort((a, b) => b.montant - a.montant);
}

/** Ce que les sorties de caisse ont payé : des dépenses, ou de l'argent déplacé (avance, versement en banque, écart). */
export function emploiDesSorties(caisse: readonly LigneCaisse[]): { depenses: number; autres: number } {
  const depenses = caisse.filter((l) => l.depense).reduce((s, l) => s + l.sortie, 0);
  return { depenses, autres: caisse.reduce((s, l) => s + l.sortie, 0) - depenses };
}

/** Bornes d'une année, ou d'un de ses mois. */
export function bornesFiches(annee: number, mois: number | null): { du: string; au: string } {
  const p = (n: number) => String(n).padStart(2, "0");
  if (!mois) return { du: `${annee}-01-01`, au: `${annee}-12-31` };
  return { du: `${annee}-${p(mois)}-01`, au: new Date(Date.UTC(annee, mois, 0)).toISOString().slice(0, 10) };
}
