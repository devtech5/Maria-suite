/**
 * Planning commun : qui est disponible, sorti ou absent. Sans base ni React.
 */

import { minutesDe, type Horaire } from "@/modules/presences/calcul";

import { DEHORS, minutesEnHeure, STATUTS, type Bloc, type EtatActuel, type Plage } from "./calcul";

export type GroupeDisponibilite = "disponible" | "occupe" | "dehors" | "absent" | "hors";
export const GROUPES: Record<GroupeDisponibilite, string> = {
  disponible: "Disponibles",
  occupe: "Occupés sur place",
  dehors: "Sortis ou en mission",
  absent: "Absents ou en congé",
  hors: "Pas au travail",
};
export const groupeConnu = (g: unknown): g is GroupeDisponibilite => typeof g === "string" && Object.hasOwn(GROUPES, g);

const ABSENTS = new Set<string>(["en_conge", "absent", "arret_maladie", "conge_maternite"]);

/** Le pointage du jour ; nul quand la personne n'a pas pointé. */
export interface PointageDuJour {
  depart: string | null;
}

export interface Disponibilite {
  groupe: GroupeDisponibilite;
  libelle: string;
  couleur: string;
}

/**
 * Où en est la personne, en croisant son planning et son pointage. Un créneau
 * en cours l'emporte. Sans créneau, « disponible » se prouve : la personne a
 * pointé et n'est pas repartie. `pointageSuivi` faux (pointage coupé) : on
 * s'en tient aux horaires.
 */
export function disponibilite(etat: EtatActuel, pointage: PointageDuJour | null, pointageSuivi: boolean): Disponibilite {
  const { libelle, couleur } = etat;
  if (etat.creneau) {
    const groupe = ABSENTS.has(etat.statut) ? "absent" : DEHORS.has(etat.statut) ? "dehors" : etat.joignable ? "disponible" : "occupe";
    return { groupe, libelle, couleur };
  }
  if (pointage?.depart) return { groupe: "hors", libelle: `Parti à ${pointage.depart}`, couleur: "#94a5ab" };
  if (etat.statut !== "disponible") return { groupe: "hors", libelle, couleur };
  if (pointageSuivi && !pointage) return { groupe: "hors", libelle: "Pas encore pointé", couleur: "#c3ced2" };
  return { groupe: "disponible", libelle, couleur };
}

/**
 * Où sera la personne un autre jour qu'aujourd'hui : absente si une absence
 * couvre sa journée, dehors ou prise si un créneau à heures le dit, sinon
 * disponible les jours où elle travaille.
 */
export function disponibiliteDuJour(blocs: readonly Pick<Bloc, "statut" | "sansHeure" | "habituel" | "debutMinutes" | "finMinutes">[], travaille: boolean): GroupeDisponibilite {
  const fermes = blocs.filter((b) => !b.sansHeure && !b.habituel);
  if (fermes.some((b) => ABSENTS.has(b.statut) && b.debutMinutes <= 720 && b.finMinutes >= 840)) return "absent";
  if (fermes.some((b) => DEHORS.has(b.statut))) return "dehors";
  if (fermes.some((b) => !ABSENTS.has(b.statut) && !STATUTS[b.statut].joignable)) return "occupe";
  return travaille ? "disponible" : "hors";
}

/** Les horaires de l'entreprise, pour qui n'a pas déclaré les siens. */
export function plagesParDefaut(h: Horaire, joursTravailles: readonly number[]): Plage[] {
  // La pause coupe la journée en deux : pendant elle, personne n'est annoncé disponible.
  const plages = h.pauseDebut && h.pauseFin ? [[h.heureArrivee, h.pauseDebut], [h.pauseFin, h.heureDepart]] : [[h.heureArrivee, h.heureDepart]];
  return joursTravailles.flatMap((jour) => plages.map(([debut, fin]) => ({ jour, debutMinutes: minutesDe(debut), finMinutes: minutesDe(fin) })).filter((p) => p.finMinutes > p.debutMinutes));
}

/** Ce qui se passe dans la journée, titre d'abord : « Livraison Bouaké », sinon le statut. */
export const titreDuBloc = (b: Pick<Bloc, "origine">, statut: string): string => b.origine?.titre ?? statut;
export const heuresDuBloc = (b: Pick<Bloc, "sansHeure" | "debutMinutes" | "finMinutes">): string =>
  b.sansHeure || (b.debutMinutes === 0 && b.finMinutes === 1440) ? "Journée" : `${minutesEnHeure(b.debutMinutes)} à ${minutesEnHeure(b.finMinutes)}`;

export interface BlocRange {
  bloc: Bloc;
  /** Rang de la bande, de 0 à `bandes - 1`. */
  bande: number;
}

/** Range les blocs qui se chevauchent sur des bandes parallèles, sans en cacher aucun. */
export function ranger(blocs: readonly Bloc[]): { ranges: BlocRange[]; bandes: number } {
  const ranges = [...blocs]
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || a.debutMinutes - b.debutMinutes || b.finMinutes - a.finMinutes)
    .map((bloc) => ({ bloc, bande: 0 }));
  const bandes: BlocRange[][] = [];
  for (const r of ranges) {
    let bande = bandes.findIndex((liste) => liste.every((x) => x.bloc.finMinutes <= r.bloc.debutMinutes || r.bloc.finMinutes <= x.bloc.debutMinutes));
    if (bande === -1) bande = bandes.push([]) - 1;
    bandes[bande].push(r);
    r.bande = bande;
  }
  return { ranges, bandes: Math.max(1, bandes.length) };
}

/** L'échelle du jour : 8 h à 18 h, élargie à ce qui déborde. Une journée entière ne l'élargit pas. */
export function echelle(blocs: readonly Pick<Bloc, "debutMinutes" | "finMinutes" | "sansHeure">[]): { debut: number; fin: number } {
  const dates = blocs.filter((b) => !b.sansHeure);
  const debuts = dates.map((b) => b.debutMinutes).filter((m) => m > 0);
  const fins = dates.map((b) => b.finMinutes).filter((m) => m < 1440);
  return { debut: Math.floor(Math.min(480, ...debuts) / 60) * 60, fin: Math.ceil(Math.max(1080, ...fins) / 60) * 60 };
}
