import { feriesProposes, joursEntre, jourSemaine, ajouterJours } from "./calcul";

/**
 * Note de service « jour férié » : la direction déclare fériée et payée une
 * journée que l'entreprise travaille d'ordinaire. Règles pures.
 *
 * Une note se prépare, se publie, s'annule. Publiée, elle pose ses jours au
 * calendrier des fériés, que registre, planning, congés et paie lisent déjà.
 */

export type StatutNote = "a_valider" | "publiee" | "annulee";

export const STATUTS_NOTE: Record<StatutNote, { libelle: string; ton: "alerte" | "valide" | "neutre" }> = {
  a_valider: { libelle: "À valider", ton: "alerte" },
  publiee: { libelle: "Publiée", ton: "valide" },
  annulee: { libelle: "Annulée", ton: "neutre" },
};

/** Une journée oubliée se régularise dans le mois. */
export const JOURS_REGULARISATION = 31;
export const JOURS_MAX_NOTE = 15;

export interface SaisieNote {
  du: string;
  au: string;
  /** Nom du jour au calendrier : « Journée accordée par la direction ». */
  libelle: string;
  objet: string;
  corps: string;
}

/** Décider revient à la direction, comme la validation des budgets. */
export const publieNotes = (droits: ReadonlySet<string>) => droits.has("budgets.direction.valider");
/** Préparer : qui décide, qui tient les présences, qui tient l'agenda de la direction. */
export const prepareNotes = (droits: ReadonlySet<string>) => publieNotes(droits) || droits.has("presences.gerer") || droits.has("planning.direction.gerer");

export function gestesNote(statut: string, droits: ReadonlySet<string>): { modifier: boolean; publier: boolean; supprimer: boolean; annuler: boolean } {
  const attente = statut === "a_valider";
  return {
    modifier: attente && prepareNotes(droits),
    supprimer: attente && prepareNotes(droits),
    publier: attente && publieNotes(droits),
    annuler: statut === "publiee" && publieNotes(droits),
  };
}

const JOUR_ENTIER = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** « jeudi 31 décembre 2026 », « vendredi 1er janvier 2027 ». */
export const jourEntier = (iso: string) => JOUR_ENTIER.format(new Date(`${iso}T00:00:00Z`)).replace(/ 1 /, " 1er ");

export const periodeNote = (du: string, au: string) => (du === au ? jourEntier(du) : `du ${jourEntier(du)} au ${jourEntier(au)}`);

/**
 * Le premier jour travaillé après la période. Les fériés du pays comptent
 * même si l'année suivante n'est pas encore posée au calendrier : fin
 * décembre, la reprise n'est pas le 1er janvier.
 */
export function repriseApres(au: string, joursTravailles: readonly number[], feries: ReadonlySet<string>, pays: string): string | null {
  const annee = Number(au.slice(0, 4));
  const connus = new Set([...feries, ...[annee, annee + 1].flatMap((a) => feriesProposes(pays, a).map((f) => f.jour))]);
  for (let j = ajouterJours(au, 1), n = 0; n < 60; j = ajouterJours(j, 1), n++) {
    if (joursTravailles.includes(jourSemaine(j)) && !connus.has(j)) return j;
  }
  return null;
}

/** Le texte proposé, que chacun corrige avant de publier. */
export function texteNote(du: string, au: string, reprise: string | null): { objet: string; corps: string } {
  const seul = du === au;
  const sujet = seul ? `la journée du ${jourEntier(du)} est déclarée fériée, chômée et payée` : `les journées du ${jourEntier(du)} au ${jourEntier(au)} sont déclarées fériées, chômées et payées`;
  return {
    objet: seul ? `Journée du ${jourEntier(du)} déclarée fériée et payée` : `Journées du ${jourEntier(du)} au ${jourEntier(au)} déclarées fériées et payées`,
    corps: [
      `La Direction informe l'ensemble du personnel que ${sujet}.`,
      seul ? "Cette journée n'entraîne aucune retenue sur le salaire et ne se déduit pas des congés." : "Ces journées n'entraînent aucune retenue sur le salaire et ne se déduisent pas des congés.",
      ...(reprise ? [`Le travail reprendra le ${jourEntier(reprise)}, aux heures habituelles.`] : []),
    ].join("\n\n"),
  };
}

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;
const dateReelle = (j: string) => DATE_ISO.test(j) && !Number.isNaN(Date.parse(`${j}T00:00:00Z`)) && new Date(`${j}T00:00:00Z`).toISOString().slice(0, 10) === j;

/** Ce qui empêche d'enregistrer ou de publier, ou `null`. */
export function refusNote(s: SaisieNote, aujourdhui: string, joursTravailles: readonly number[]): string | null {
  if (!dateReelle(s.du) || !dateReelle(s.au)) return "Indiquez une date valide.";
  if (s.au < s.du) return "Le dernier jour précède le premier.";
  if (s.au > ajouterJours(s.du, JOURS_MAX_NOTE - 1)) return `Une note couvre ${JOURS_MAX_NOTE} jours au plus.`;
  if (s.du < ajouterJours(aujourdhui, -JOURS_REGULARISATION)) return `Une journée passée se régularise dans les ${JOURS_REGULARISATION} jours.`;
  if (!joursEntre(s.du, s.au).some((j) => joursTravailles.includes(jourSemaine(j)))) return "Ce jour n'est pas travaillé d'ordinaire : il n'y a rien à déclarer férié.";
  if (s.libelle.length < 2 || s.libelle.length > 80) return "Nommez le jour férié, en 80 caractères au plus.";
  if (s.objet.length < 5 || s.objet.length > 200) return "L'objet de la note compte de 5 à 200 caractères.";
  if (s.corps.length < 20 || s.corps.length > 3000) return "Le texte de la note compte de 20 à 3 000 caractères.";
  return null;
}
