/**
 * Rentabilité par chantier : règles pures, sans base.
 *
 * Programme comptable 2027 : « la marge d'un chantier doit être calculée en
 * comparant le chiffre d'affaires reconnu et les coûts correspondants, et non
 * simplement les encaissements et décaissements ». D'où trois lectures
 * séparées, jamais mélangées : la marge (HT, travaux exécutés contre coûts),
 * le marché (ce que le client doit encore) et la trésorerie (TTC, encaissé
 * contre payé).
 */

/** Natures de coût d'un chantier, dans l'ordre du programme comptable. */
export const POSTES_COUT = {
  materiaux: "Matériaux de construction",
  main_oeuvre: "Main-d'œuvre",
  sous_traitance: "Sous-traitance",
  transport: "Transport",
  location_engins: "Location d'engins",
  carburant: "Carburant",
  frais_chantier: "Frais de chantier",
  autres: "Autres charges directes",
} as const;

export type PosteCout = keyof typeof POSTES_COUT;
export const ORDRE_POSTES = Object.keys(POSTES_COUT) as PosteCout[];

export function posteConnu(cle: string): cle is PosteCout {
  return Object.hasOwn(POSTES_COUT, cle);
}

/** Pièces qui ne disent pas d'elles-mêmes leur chantier, et qu'on lui impute. */
export const SOURCES_IMPUTABLES = {
  facture_fournisseur: "Facture fournisseur",
  bon_caisse: "Bon de caisse",
  avance_justifiee: "Avance justifiée",
  sortie_stock: "Sortie de stock",
  encaissement: "Versement client",
} as const;

export type SourceImputable = keyof typeof SOURCES_IMPUTABLES;

export function sourceConnue(cle: string): cle is SourceImputable {
  return Object.hasOwn(SOURCES_IMPUTABLES, cle);
}

/** Toutes les origines d'un coût : les pièces imputées, et celles qui portent déjà leur projet. */
export const LIBELLE_ORIGINE: Record<string, string> = {
  ...SOURCES_IMPUTABLES,
  depense: "Dépense de projet",
  pointage: "Pointage des intervenants",
  prestation: "Prestation",
};

/**
 * Nature de coût proposée d'après le compte de charge SYSCOHADA. Le préfixe
 * le plus long l'emporte : 6042 (carburant) avant 604 (matériaux).
 */
const POSTE_PAR_COMPTE: readonly [string, PosteCout][] = [
  ["6042", "carburant"],
  ["6053", "carburant"],
  ["6051", "frais_chantier"],
  ["6052", "frais_chantier"],
  ["601", "materiaux"],
  ["602", "materiaux"],
  ["604", "materiaux"],
  ["605", "materiaux"],
  ["608", "materiaux"],
  ["61", "transport"],
  ["621", "sous_traitance"],
  ["622", "location_engins"],
  ["624", "frais_chantier"],
  ["625", "frais_chantier"],
  ["627", "frais_chantier"],
  ["628", "frais_chantier"],
  ["632", "sous_traitance"],
  ["637", "main_oeuvre"],
  ["64", "frais_chantier"],
  ["66", "main_oeuvre"],
];

export function posteDuCompte(compte: string | null): PosteCout {
  let meilleur: [string, PosteCout] | null = null;
  for (const regle of POSTE_PAR_COMPTE) {
    if (compte?.startsWith(regle[0]) && (!meilleur || regle[0].length > meilleur[0].length)) meilleur = regle;
  }
  return meilleur?.[1] ?? "autres";
}

export interface CoutChantier {
  poste: PosteCout;
  /** Coût hors taxes ; négatif pour une correction de pointage. */
  ht: number;
}

export type OrigineBudget = "nature" | "dqe" | "projet" | null;

export interface DonneesChantier {
  /** Marché HT : conditions du marché, sinon prix de vente, sinon total du DQE. */
  marcheHt: number | null;
  tauxTvaBp: number;
  avanceDemarrage: number;
  /** Cumul HT des travaux de la dernière situation ; nul sans situation. */
  situeHt: number | null;
  factureHt: number;
  factureTtc: number;
  /** Net à payer des factures émises : TTC moins retenue et avance. */
  factureNet: number;
  retenueGarantie: number;
  avanceImputee: number;
  /** Règlements des factures du chantier. */
  regle: number;
  /** Versements du client reçus sans facture et imputés au chantier. */
  versements: number;
  /** Ce qui est sorti de la caisse ou de la banque pour le chantier, TTC. */
  payeTtc: number;
  budgets: Partial<Record<PosteCout, number>>;
  debourseDqe: number;
  budgetProjet: number | null;
  couts: readonly CoutChantier[];
}

export interface LignePoste {
  poste: PosteCout;
  budget: number | null;
  reel: number;
  /** Budget moins réel ; négatif en dépassement ; nul sans budget par nature. */
  ecart: number | null;
}

export type EtatChantier = "deficitaire" | "a_surveiller" | "rentable" | "sans_chiffre";

export const LIBELLE_ETAT_CHANTIER: Record<EtatChantier, string> = {
  deficitaire: "Déficitaire",
  a_surveiller: "À surveiller",
  rentable: "Rentable",
  sans_chiffre: "Pas encore de chiffre",
};

export interface RentabiliteChantier {
  postes: LignePoste[];
  coutReel: number;
  budget: number | null;
  origineBudget: OrigineBudget;
  /** Coût réel sur budget, en points de base. */
  consommationBp: number | null;
  /** Chiffre d'affaires reconnu, HT : travaux exécutés, ou facturés s'il y a plus. */
  chiffreReconnu: number;
  margePrevue: number | null;
  margePrevueBp: number | null;
  margeReelle: number;
  margeReelleBp: number | null;
  marche: {
    marcheHt: number | null;
    marcheTtc: number | null;
    avanceDemarrage: number;
    avanceImputee: number;
    factureHt: number;
    encaisse: number;
    retenueGarantie: number;
    /** Reste dû sur les factures émises, retenue exclue. */
    resteFactures: number;
    /** Travaux exécutés pas encore facturés, HT. */
    nonFacture: number;
    /** Marché TTC moins tout ce qui est encaissé. */
    resteAEncaisser: number | null;
  };
  tresorerie: number;
  etat: EtatChantier;
}

const DIX_MILLE = BigInt(10_000);

/** Part en points de base, tronquée ; nulle sans base. */
export function partBp(partie: number, total: number): number | null {
  return total > 0 ? Number((BigInt(partie) * DIX_MILLE) / BigInt(total)) : null;
}

function avecTva(ht: number, tauxBp: number): number {
  return ht + Number((BigInt(ht) * BigInt(tauxBp) + DIX_MILLE / BigInt(2)) / DIX_MILLE);
}

export function rentabilite(d: DonneesChantier): RentabiliteChantier {
  const parPoste = new Map<PosteCout, number>();
  for (const c of d.couts) parPoste.set(c.poste, (parPoste.get(c.poste) ?? 0) + c.ht);
  const coutReel = [...parPoste.values()].reduce((s, v) => s + v, 0);

  // Le budget par nature d'abord ; à défaut le déboursé du DQE, puis l'enveloppe du projet.
  const totalNature = ORDRE_POSTES.reduce((s, p) => s + (d.budgets[p] ?? 0), 0);
  const [budget, origineBudget]: [number | null, OrigineBudget] =
    totalNature > 0
      ? [totalNature, "nature"]
      : d.debourseDqe > 0
        ? [d.debourseDqe, "dqe"]
        : d.budgetProjet !== null && d.budgetProjet > 0
          ? [d.budgetProjet, "projet"]
          : [null, null];

  const postes = ORDRE_POSTES.map((poste): LignePoste => {
    const reel = parPoste.get(poste) ?? 0;
    const prevu = origineBudget === "nature" ? (d.budgets[poste] ?? 0) : null;
    return { poste, budget: prevu, reel, ecart: prevu === null ? null : prevu - reel };
  });

  const chiffreReconnu = Math.max(d.situeHt ?? 0, d.factureHt);
  const margePrevue = d.marcheHt === null || budget === null ? null : d.marcheHt - budget;
  const margePrevueBp = margePrevue === null || d.marcheHt === null ? null : partBp(margePrevue, d.marcheHt);
  const margeReelle = chiffreReconnu - coutReel;
  const margeReelleBp = partBp(margeReelle, chiffreReconnu);
  const consommationBp = budget === null ? null : partBp(coutReel, budget);

  const marcheTtc = d.marcheHt === null ? null : avecTva(d.marcheHt, d.tauxTvaBp);
  const encaisse = d.regle + d.versements;

  let etat: EtatChantier;
  if (budget !== null && coutReel > budget) etat = margeReelle < 0 ? "deficitaire" : "a_surveiller";
  else if (chiffreReconnu === 0) etat = "sans_chiffre";
  else if (margeReelle < 0) etat = "deficitaire";
  else if (margePrevueBp !== null && margeReelleBp !== null && margeReelleBp < margePrevueBp) etat = "a_surveiller";
  else etat = "rentable";

  return {
    postes,
    coutReel,
    budget,
    origineBudget,
    consommationBp,
    chiffreReconnu,
    margePrevue,
    margePrevueBp,
    margeReelle,
    margeReelleBp,
    marche: {
      marcheHt: d.marcheHt,
      marcheTtc,
      avanceDemarrage: d.avanceDemarrage,
      avanceImputee: d.avanceImputee,
      factureHt: d.factureHt,
      encaisse,
      retenueGarantie: d.retenueGarantie,
      resteFactures: Math.max(0, d.factureNet - d.regle),
      nonFacture: Math.max(0, (d.situeHt ?? 0) - d.factureHt),
      resteAEncaisser: marcheTtc === null ? null : Math.max(0, marcheTtc - encaisse),
    },
    tresorerie: encaisse - d.payeTtc,
    etat,
  };
}

/** Un chantier ouvert sans aucun budget enfreint la première règle de gestion. */
export function manqueBudget(statut: string, origine: OrigineBudget): boolean {
  return (statut === "en_cours" || statut === "suspendu") && origine === null;
}
