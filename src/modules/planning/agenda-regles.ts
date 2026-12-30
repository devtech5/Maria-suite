/**
 * Agenda de la Présidente : les règles, sans base ni React.
 *
 * L'assistant(e) y pose les rendez-vous, applique des programmes de semaine
 * réutilisables, et place un IMPRÉVU quand l'urgence l'exige. L'imprévu
 * passe toujours : ce qu'il heurte se replace, jamais l'inverse.
 */

import { ajouterJours, instantLocal, jourLocal, jourSemaine, LIBELLES_JOURS } from "@/modules/presences/calcul";

import { chevauche, heureEnMinutes, minutesEnHeure } from "./calcul";
import { parametre } from "@/lib/parametres";

export const GENRES = {
  rendez_vous: "Rendez-vous",
  reunion: "Réunion",
  visite: "Visite de terrain",
  deplacement: "Déplacement",
  appel: "Appel",
  dossiers: "Travail sur dossiers",
  autre: "Autre",
} as const;
export type GenreEvenement = keyof typeof GENRES;
export const genreConnu = (g: unknown): g is GenreEvenement => typeof g === "string" && Object.hasOwn(GENRES, g);

/** Un rendez-vous hybride se tient dans une salle ET par un lien vidéo. */
export const MODES = { sur_place: "Sur place", a_distance: "À distance", hybride: "Hybride" } as const;
export type ModeEvenement = keyof typeof MODES;
export const modeConnu = (m: unknown): m is ModeEvenement => typeof m === "string" && Object.hasOwn(MODES, m);

/** Un lien de réunion ouvert par tous : https seulement, jamais un `javascript:`. */
export function lienValide(lien: string): boolean {
  try {
    return new URL(lien).protocol === "https:";
  } catch {
    return false;
  }
}

export interface Occupation {
  id: string;
  debut: Date;
  fin: Date;
}

// ------------------------------------------------------------- imprévu

export interface EffetUrgence<E extends Occupation> {
  /** Pas encore commencés : à replacer, ou décalés. */
  deplaces: E[];
  /** Déjà en cours : ils s'arrêtent quand l'imprévu commence. */
  ecourtes: E[];
}

/** Ce que l'imprévu heurte. Un rendez-vous entamé ne se replace pas : il s'écourte. */
export function effetUrgence<E extends Occupation>(urgence: { debut: Date; fin: Date }, prevus: readonly E[], maintenant: Date): EffetUrgence<E> {
  const touches = prevus.filter((e) => chevauche(e, urgence));
  const entame = (e: E) => e.debut < maintenant && e.debut < urgence.debut;
  return { deplaces: touches.filter((e) => !entame(e)), ecourtes: touches.filter(entame) };
}

/** Heures où l'on replace un rendez-vous : 8 h à 18 h, du lundi au vendredi. */
export const ouvertureMinutes = (): number => parametre("ouvertureAgenda");
export const fermetureMinutes = (): number => parametre("fermetureAgenda");
const PAS_MS = 30 * 60_000;
const HORIZON_JOURS = 30;

/** L'instant arrondi à la demi-heure suivante. */
const demiHeure = (d: Date) => new Date(Math.ceil(d.getTime() / PAS_MS) * PAS_MS);

/**
 * Premier créneau libre de cette durée après un instant, en heures de bureau,
 * hors jours fériés. Un rendez-vous plus long que la journée ouvre à 8 h le
 * premier jour libre. Nul si rien ne se libère en trente jours.
 */
export function prochainLibre(dureeMs: number, apres: Date, occupes: readonly { debut: Date; fin: Date }[], fuseau: string, feries: ReadonlySet<string> = new Set()): { debut: Date; fin: Date } | null {
  const premier = jourLocal(apres, fuseau);
  const pleineJournee = dureeMs >= (fermetureMinutes() - ouvertureMinutes()) * 60_000;
  for (let i = 0; i <= HORIZON_JOURS; i++) {
    const jour = ajouterJours(premier, i);
    if (jourSemaine(jour) >= 6 || feries.has(jour)) continue;
    const ouverture = instantLocal(jour, minutesEnHeure(ouvertureMinutes()), fuseau);
    const fermeture = instantLocal(jour, minutesEnHeure(fermetureMinutes()), fuseau);
    let debut = apres > ouverture ? demiHeure(apres) : ouverture;
    while (debut < fermeture) {
      const fin = new Date(debut.getTime() + dureeMs);
      if (pleineJournee ? debut > ouverture : fin > fermeture) break;
      const obstacle = occupes.filter((o) => chevauche(o, { debut, fin })).sort((a, b) => b.fin.getTime() - a.fin.getTime())[0];
      if (!obstacle) return { debut, fin };
      debut = demiHeure(obstacle.fin);
    }
  }
  return null;
}

// ---------------------------------------------------------- programmes

/** Une ligne de programme : le même rendez-vous, chaque semaine, ce jour-là. */
export interface LigneProgramme {
  /** Stable d'un enregistrement à l'autre : elle évite d'appliquer deux fois la même ligne. */
  cle: string;
  jour: number;
  debutMinutes: number;
  finMinutes: number;
  titre: string;
  genre: GenreEvenement;
  mode: ModeEvenement;
  lieu: string | null;
  /** Ce qui doit en sortir : « Feuille de route hebdomadaire ». */
  livrable: string | null;
}

/** À qui sert un programme : l'agenda de la Présidente, ou la semaine d'un collaborateur. */
export type PorteeProgramme = "direction" | "equipe";

export const LIGNES_PROGRAMME_MAX = 60;
export const SEMAINES_MAX = 12;

const texte = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Relit les lignes reçues du navigateur ; lève sur la première qui ne tient pas. */
export function lireProgramme(brut: unknown): LigneProgramme[] {
  if (!Array.isArray(brut) || brut.length === 0) throw new Error("Ajoutez au moins une ligne au programme.");
  if (brut.length > LIGNES_PROGRAMME_MAX) throw new Error(`${LIGNES_PROGRAMME_MAX} lignes au plus.`);
  const cles = new Set<string>();
  const lignes = brut.map((l: Record<string, unknown> | null, i): LigneProgramme => {
    const refus = (m: string) => new Error(`Ligne ${i + 1} : ${m}`);
    const cle = texte(l?.cle, 40);
    if (!/^[\w-]{1,40}$/.test(cle) || cles.has(cle)) throw refus("illisible, retirez-la et ressaisissez-la.");
    cles.add(cle);
    const jour = Number(l?.jour);
    if (!Number.isInteger(jour) || jour < 1 || jour > 7) throw refus("choisissez le jour.");
    const debutMinutes = heureEnMinutes(texte(l?.debut, 5));
    const finMinutes = heureEnMinutes(texte(l?.fin, 5));
    if (debutMinutes === null || finMinutes === null) throw refus("indiquez les heures.");
    if (finMinutes <= debutMinutes) throw refus("la fin doit venir après le début.");
    const titre = texte(l?.titre, 160);
    if (titre.length < 2) throw refus("indiquez l'objet.");
    if (!genreConnu(l?.genre) || !modeConnu(l?.mode)) throw refus("type inconnu.");
    return { cle, jour, debutMinutes, finMinutes, titre, genre: l.genre, mode: l.mode, lieu: texte(l?.lieu, 160) || null, livrable: texte(l?.livrable, 160) || null };
  });
  for (let jour = 1; jour <= 7; jour++) {
    const duJour = lignes.filter((l) => l.jour === jour).sort((a, b) => a.debutMinutes - b.debutMinutes);
    if (duJour.some((l, i) => i > 0 && l.debutMinutes < duJour[i - 1].finMinutes)) throw new Error(`Le ${LIBELLES_JOURS[jour - 1]}, deux lignes se chevauchent.`);
  }
  return lignes;
}

export interface Occurrence {
  cleProgramme: string;
  ligne: LigneProgramme;
  debut: Date;
  fin: Date;
}

/** Les genres qui sortent la personne du bureau. */
export const GENRES_DEHORS: ReadonlySet<GenreEvenement> = new Set(["visite", "deplacement"]);

/** Les rendez-vous d'un programme sur ces semaines ; un jour férié ou déjà passé se saute. */
export function occurrences(lignes: readonly LigneProgramme[], lundi: string, semaines: number, fuseau: string, maintenant: Date, feries: ReadonlySet<string> = new Set()): Occurrence[] {
  return Array.from({ length: semaines }, (_, s) => s)
    .flatMap((s) =>
      lignes.map((ligne) => {
        const jour = ajouterJours(lundi, s * 7 + ligne.jour - 1);
        return {
          jour,
          cleProgramme: `${ligne.cle}:${jour}`,
          ligne,
          debut: instantLocal(jour, minutesEnHeure(ligne.debutMinutes), fuseau),
          fin: ligne.finMinutes >= 1440 ? instantLocal(ajouterJours(jour, 1), "00:00", fuseau) : instantLocal(jour, minutesEnHeure(ligne.finMinutes), fuseau),
        };
      }),
    )
    .filter((o) => !feries.has(o.jour) && o.debut > maintenant)
    .map(({ cleProgramme, ligne, debut, fin }) => ({ cleProgramme, ligne, debut, fin }))
    .sort((a, b) => a.debut.getTime() - b.debut.getTime());
}
