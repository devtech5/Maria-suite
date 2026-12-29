/**
 * Semaines types prêtes à l'emploi, tirées des documents remis par la
 * direction le 29 décembre 2026. On part d'un modèle, on l'enregistre, puis
 * on le corrige librement : le modèle d'ici ne change pas.
 */

import type { GenreEvenement, LigneProgramme } from "./agenda-regles";
import { heureEnMinutes } from "./calcul";

export interface ModeleSemaine {
  cle: string;
  nom: string;
  description: string;
  lignes: LigneProgramme[];
}

type Ligne = [jour: number, debut: string, fin: string, titre: string, livrable?: string | null, genre?: GenreEvenement];

const lignes = (liste: readonly Ligne[]): LigneProgramme[] =>
  liste.map(([jour, debut, fin, titre, livrable = null, genre = "dossiers"], i) => ({
    cle: `l${i + 1}`,
    jour,
    debutMinutes: heureEnMinutes(debut)!,
    finMinutes: heureEnMinutes(fin)!,
    titre,
    genre,
    mode: "sur_place",
    lieu: null,
    livrable,
  }));

const ROUTINE: readonly [string, string, string, GenreEvenement?][] = [
  ["08:30", "09:00", "Revue des urgences, messages, agenda et priorités de la PDG"],
  ["09:30", "10:00", "Brief rapide avec la PDG : 3 à 5 priorités du jour", "reunion"],
  ["10:00", "12:00", "Exécution : réunions, appels, courriers, dossiers et relances"],
  ["14:00", "16:30", "Point sur les actions, urgences et suivi des dossiers en cours"],
  ["16:30", "17:00", "Compte rendu de fin de journée : réalisé, en attente, alertes, lendemain"],
];

export const MODELES_SEMAINE: readonly ModeleSemaine[] = [
  {
    cle: "assistante_direction",
    nom: "Assistante de direction",
    description: "Plan de travail hebdomadaire : coordination, suivi des décisions, échéances, rapport du vendredi.",
    lignes: lignes([
      [1, "08:30", "09:00", "Revue de la semaine : agenda PDG, priorités, échéances, urgences", "Feuille de route hebdomadaire"],
      [1, "09:00", "12:00", "Coordination : réunions, courriers, dossiers prioritaires", "Points d'action affectés"],
      [1, "14:00", "17:00", "Suivi opérationnel : relances et avancement des dossiers", "Tableau de suivi mis à jour"],
      [2, "08:30", "12:00", "Préparation et exécution : dossiers, réunions, correspondances", "Documents validés et transmis"],
      [2, "14:00", "17:00", "Suivi des décisions : vérifier l'exécution des instructions de la PDG", "État des décisions"],
      [3, "08:30", "12:00", "Coordination interne : directions, responsables, partenaires", "Blocages identifiés"],
      [3, "14:00", "17:00", "Réunions et dossiers : compte rendu, classement, actions", "PV ou compte rendu, et plan d'action"],
      [4, "08:30", "12:00", "Contrôle des échéances : contrats, projets, paiements, livrables", "Alertes et relances"],
      [4, "14:00", "17:00", "Appui à la PDG : notes de synthèse et préparation des arbitrages", "Dossiers décisionnels"],
      [5, "08:30", "12:00", "Suivi final : clôture des actions de la semaine", "Actions réalisées ou reportées"],
      [5, "14:00", "16:00", "Reporting : bilan, indicateurs, difficultés, priorités de la semaine suivante", "Rapport hebdomadaire PDG"],
      [5, "16:00", "17:00", "Planification : agenda et priorités de la semaine suivante", "Feuille de route de la semaine suivante"],
    ]),
  },
  {
    cle: "routine_assistante",
    nom: "Routine quotidienne de l'assistante",
    description: "La même journée du lundi au vendredi : urgences, brief avec la PDG, exécution, suivi, compte rendu.",
    lignes: lignes([1, 2, 3, 4, 5].flatMap((jour) => ROUTINE.map(([debut, fin, titre, genre]): Ligne => [jour, debut, fin, titre, null, genre]))),
  },
  {
    cle: "commercial_btp",
    nom: "Commercial BTP",
    description: "Semaine du chargé d'affaires : appels, tournées de chantiers, prescripteurs, négociation, bilan.",
    lignes: lignes([
      [1, "08:00", "12:30", "Briefing avec la direction, veille des appels d'offres et permis, tournées de la semaine", "Tournées planifiées"],
      [1, "14:00", "18:00", "Appels sortants et relance des devis de la semaine précédente", "20 appels, 4 à 6 rendez-vous fixés", "appel"],
      [2, "08:00", "12:30", "Tournée terrain zone A : chantiers en cours, conducteurs de travaux", "4 visites de chantier", "visite"],
      [2, "14:00", "18:00", "Rendez-vous clients et prospects en zone A, relevés techniques", "3 rendez-vous commerciaux", "visite"],
      [3, "08:00", "12:30", "Rendez-vous prescripteurs : architectes, bureaux d'études, économistes", "2 rendez-vous prescripteurs", "visite"],
      [3, "14:00", "18:00", "Bureau et études : analyse des CCTP, chiffrage, rédaction des offres", "3 à 5 devis rédigés et envoyés"],
      [4, "08:00", "12:30", "Tournée terrain zone B : entreprises générales et artisans", "4 visites de terrain", "visite"],
      [4, "14:00", "18:00", "Soutenance d'offres, négociation, signature des contrats", "3 rendez-vous de négociation", "rendez_vous"],
      [5, "08:00", "12:30", "Relance des devis stratégiques, coordination logistique et travaux", "Devis en attente relancés", "appel"],
      [5, "14:00", "18:00", "Mise à jour des clients et prévisions, bilan de la semaine", "Rapport hebdomadaire remis avant 16 h 30"],
    ]),
  },
];

export const modeleSemaine = (cle: unknown): ModeleSemaine | undefined => MODELES_SEMAINE.find((m) => m.cle === cle);
