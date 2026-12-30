/** Règles des tâches qui se répètent, sans base. Importable depuis le navigateur. */

export type Frequence = "jour_ouvre" | "semaine" | "quinzaine" | "mois" | "trimestre" | "semestre" | "annee";

export const LIBELLE_FREQUENCE: Record<Frequence, string> = {
  jour_ouvre: "Chaque jour, du lundi au vendredi",
  semaine: "Chaque semaine",
  quinzaine: "Toutes les deux semaines",
  mois: "Chaque mois",
  trimestre: "Tous les trois mois",
  semestre: "Tous les six mois",
  annee: "Chaque année",
};

export const FREQUENCES = Object.keys(LIBELLE_FREQUENCE) as Frequence[];

const MOIS: Partial<Record<Frequence, number>> = { mois: 1, trimestre: 3, semestre: 6, annee: 12 };

export function ajouterJours(iso: string, jours: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + jours * 86_400_000).toISOString().slice(0, 10);
}

const joursEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** Même quantième, `mois` mois plus tard ; le dernier jour quand le mois est trop court. */
function ajouterMois(iso: string, mois: number): string {
  const [a, m, j] = iso.split("-").map(Number);
  const dernier = new Date(Date.UTC(a, m + mois, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + mois, Math.min(j, dernier))).toISOString().slice(0, 10);
}

/**
 * Première échéance à partir de `depuis`, ce jour compris. Toujours comptée
 * depuis la PREMIÈRE échéance : un 31 qui passe par février revient au 31 en
 * mars, il ne reste pas au 28.
 */
export function echeanceDepuis(premiere: string, frequence: Frequence, depuis: string): string {
  const cible = depuis > premiere ? depuis : premiere;
  const mois = MOIS[frequence];
  if (mois) {
    const ecart = (Number(cible.slice(0, 4)) - Number(premiere.slice(0, 4))) * 12 + Number(cible.slice(5, 7)) - Number(premiere.slice(5, 7));
    for (let n = Math.max(0, Math.floor(ecart / mois)); ; n++) {
      const date = ajouterMois(premiere, n * mois);
      if (date >= cible) return date;
    }
  }
  if (frequence === "jour_ouvre") {
    let date = cible;
    while ([0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay())) date = ajouterJours(date, 1);
    return date;
  }
  const pas = frequence === "semaine" ? 7 : 14;
  return ajouterJours(premiere, Math.ceil(joursEntre(premiere, cible) / pas) * pas);
}

/** L'échéance qui suit celle-ci. */
export const echeanceSuivante = (premiere: string, frequence: Frequence, courante: string) => echeanceDepuis(premiere, frequence, ajouterJours(courante, 1));
