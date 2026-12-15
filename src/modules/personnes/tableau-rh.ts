/**
 * Tableau de bord RH : indicateurs de l'effectif, calculés sans base à partir
 * des fiches en poste. Tout en entiers : ancienneté et âge en mois, moyennes
 * arrondies à l'entier inférieur.
 */

export interface FicheTableau {
  contrat: "cdi" | "cdd" | "stage" | "essai";
  debut: string;
  fin: string | null;
  finPeriodeEssai: string | null;
  sexe: string | null;
  dateNaissance: string | null;
  service: string | null;
  numeroCnps: string | null;
  salaireBase: number;
}

/** Mois entiers révolus entre deux jours `AAAA-MM-JJ`. Négatif si `a` suit `b`. */
export function moisEntre(a: string, b: string): number {
  const [ya, ma, ja] = a.split("-").map(Number);
  const [yb, mb, jb] = b.split("-").map(Number);
  let m = (yb - ya) * 12 + (mb - ma);
  if (m > 0 && jb < ja) m -= 1;
  else if (m < 0 && jb > ja) m += 1;
  return m;
}

/** Jours entre deux jours `AAAA-MM-JJ` (b − a). */
export function joursEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export const TRANCHES_ANCIENNETE = ["< 1 an", "1 à 3 ans", "3 à 5 ans", "5 à 10 ans", "10 ans et +"] as const;
export const TRANCHES_AGE = ["< 25 ans", "25-34 ans", "35-44 ans", "45-54 ans", "55 ans et +"] as const;

function trancheAnciennete(mois: number): (typeof TRANCHES_ANCIENNETE)[number] {
  if (mois < 12) return "< 1 an";
  if (mois < 36) return "1 à 3 ans";
  if (mois < 60) return "3 à 5 ans";
  if (mois < 120) return "5 à 10 ans";
  return "10 ans et +";
}

function trancheAge(mois: number): (typeof TRANCHES_AGE)[number] {
  const ans = Math.floor(mois / 12);
  if (ans < 25) return "< 25 ans";
  if (ans < 35) return "25-34 ans";
  if (ans < 45) return "35-44 ans";
  if (ans < 55) return "45-54 ans";
  return "55 ans et +";
}

const compter = <K extends string>(cles: readonly K[], valeurs: K[]) => cles.map((cle) => ({ libelle: cle, valeur: valeurs.filter((v) => v === cle).length }));

export interface IndicateursRh {
  effectif: number;
  femmes: number;
  hommes: number;
  sexeInconnu: number;
  parContrat: Record<FicheTableau["contrat"], number>;
  parService: { libelle: string; valeur: number }[];
  anciennete: { libelle: string; valeur: number }[];
  ages: { libelle: string; valeur: number }[];
  /** Ancienneté moyenne, en mois entiers. */
  ancienneteMoyenneMois: number;
  /** Âge moyen, en années entières, sur les fiches qui portent une date de naissance. */
  ageMoyen: number | null;
  /** Embauches par mois sur les 12 derniers mois, du plus ancien au courant. */
  embauches: { mois: string; valeur: number }[];
  embauchesAnnee: number;
  echeances60: number;
  contratsExpires: number;
  essaisEnCours: number;
  essais30: number;
  sansCnps: number;
  masseSalariale: number;
}

/** `AAAA-MM` du mois `decalage` mois avant celui de `jour`. */
function moisAvant(jour: string, decalage: number): string {
  const [y, m] = jour.split("-").map(Number);
  const total = y * 12 + (m - 1) - decalage;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export function indicateursRh(fiches: readonly FicheTableau[], aujourdhui: string): IndicateursRh {
  const enPoste = fiches.filter((f) => f.debut <= aujourdhui);
  const anciennetes = enPoste.map((f) => Math.max(0, moisEntre(f.debut, aujourdhui)));
  const ages = fiches.filter((f) => f.dateNaissance).map((f) => moisEntre(f.dateNaissance as string, aujourdhui));
  const services = new Map<string, number>();
  for (const f of fiches) {
    const cle = f.service?.trim() || "Sans service";
    services.set(cle, (services.get(cle) ?? 0) + 1);
  }
  const mois = Array.from({ length: 12 }, (_, i) => moisAvant(aujourdhui, 11 - i));
  const annee = aujourdhui.slice(0, 4);
  const terme = (f: FicheTableau) => (f.contrat === "cdi" || !f.fin ? null : joursEntre(aujourdhui, f.fin));
  const essai = (f: FicheTableau) => (f.finPeriodeEssai && f.finPeriodeEssai >= aujourdhui ? joursEntre(aujourdhui, f.finPeriodeEssai) : null);

  return {
    effectif: fiches.length,
    femmes: fiches.filter((f) => f.sexe === "F").length,
    hommes: fiches.filter((f) => f.sexe === "M").length,
    sexeInconnu: fiches.filter((f) => f.sexe !== "F" && f.sexe !== "M").length,
    parContrat: {
      cdi: fiches.filter((f) => f.contrat === "cdi").length,
      cdd: fiches.filter((f) => f.contrat === "cdd").length,
      stage: fiches.filter((f) => f.contrat === "stage").length,
      essai: fiches.filter((f) => f.contrat === "essai").length,
    },
    parService: [...services].map(([libelle, valeur]) => ({ libelle, valeur })).sort((a, b) => b.valeur - a.valeur || a.libelle.localeCompare(b.libelle, "fr")),
    anciennete: compter(TRANCHES_ANCIENNETE, anciennetes.map(trancheAnciennete)),
    ages: compter(TRANCHES_AGE, ages.map(trancheAge)),
    ancienneteMoyenneMois: anciennetes.length ? Math.floor(anciennetes.reduce((s, m) => s + m, 0) / anciennetes.length) : 0,
    ageMoyen: ages.length ? Math.floor(ages.reduce((s, m) => s + m, 0) / ages.length / 12) : null,
    embauches: mois.map((m) => ({ mois: m, valeur: fiches.filter((f) => f.debut.slice(0, 7) === m).length })),
    embauchesAnnee: fiches.filter((f) => f.debut.slice(0, 4) === annee && f.debut <= aujourdhui).length,
    echeances60: fiches.filter((f) => {
      const j = terme(f);
      return j !== null && j >= 0 && j <= 60;
    }).length,
    contratsExpires: fiches.filter((f) => {
      const j = terme(f);
      return j !== null && j < 0;
    }).length,
    essaisEnCours: fiches.filter((f) => essai(f) !== null).length,
    essais30: fiches.filter((f) => {
      const j = essai(f);
      return j !== null && j <= 30;
    }).length,
    sansCnps: fiches.filter((f) => !f.numeroCnps).length,
    masseSalariale: fiches.reduce((s, f) => s + f.salaireBase, 0),
  };
}

/** « 4 ans 3 mois », « 7 mois ». */
export function dureeLisible(mois: number): string {
  const ans = Math.floor(mois / 12);
  const reste = mois % 12;
  const a = ans > 0 ? `${ans} an${ans > 1 ? "s" : ""}` : "";
  const m = reste > 0 || ans === 0 ? `${reste} mois` : "";
  return [a, m].filter(Boolean).join(" ");
}
