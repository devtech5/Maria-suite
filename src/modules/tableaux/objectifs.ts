/**
 * Objectifs des postes, repris des documents remis par le propriétaire
 * (29 décembre 2026) : la feuille de route du chargé d'affaires BTP et le
 * plan de travail du technicien BTP. Sans base ni React.
 */

import { ajouterJours, jourSemaine } from "@/modules/presences/calcul";

/** Activité attendue d'un commercial chaque semaine : le plancher, et le libellé de la fourchette. */
export const SEMAINE_COMMERCIALE = {
  visites: { libelle: "Visites de chantiers", cible: 8, fourchette: "8 à 10" },
  rendez_vous: { libelle: "Rendez-vous", cible: 10, fourchette: "10 à 12" },
  appels: { libelle: "Appels qualifiés", cible: 20, fourchette: "20" },
  devis: { libelle: "Devis émis", cible: 3, fourchette: "3 à 5" },
} as const;
export type ActiviteCommerciale = keyof typeof SEMAINE_COMMERCIALE;

/** Part des devis émis qui doivent aboutir. */
export const TRANSFORMATION_CIBLE = 25;
/** De l'ouverture de l'affaire à la remise du devis. */
export const DELAI_OFFRE_HEURES = 72;
/** Un devis sans réponse se relance dans ce délai. */
export const RELANCE_JOURS_OUVRES = 5;

/** La semaine type : ce que chaque jour ouvré porte en priorité. */
export const JOURNEES_COMMERCIALES = [
  { titre: "Stratégie et appels", actions: "Point avec la direction, veille des appels d'offres, appels sortants, relance des devis de la semaine passée." },
  { titre: "Terrain et chantiers", actions: "Tournée de la première zone, visites de chantiers, rendez-vous clients, relevés pour chiffrage." },
  { titre: "Prescripteurs et chiffrage", actions: "Architectes et bureaux d'études, analyse des cahiers des charges, rédaction et envoi des offres." },
  { titre: "Terrain et négociation", actions: "Tournée de la deuxième zone, soutenance des offres, négociation, signature des commandes." },
  { titre: "Suivi, CRM et bilan", actions: "Relance des devis stratégiques, mise à jour des affaires, bilan de la semaine à remettre avant 16 h 30." },
] as const;

export function journeeCommerciale(jour: string): (typeof JOURNEES_COMMERCIALES)[number] | null {
  return JOURNEES_COMMERCIALES[jourSemaine(jour) - 1] ?? null;
}

/** Intégration d'un commercial : trois étapes de trente jours. */
export const ETAPES_INTEGRATION = [
  { titre: "Immersion", objectif: "Cartographie du secteur et 50 prospects prioritaires qualifiés." },
  { titre: "Déploiement", objectif: "12 à 15 rendez-vous qualifiés par semaine, tous les devis relancés sous 5 jours ouvrés." },
  { titre: "Accélération", objectif: "80 à 100 % de l'objectif mensuel, plus de 25 % des devis transformés." },
] as const;

/** L'étape d'intégration au jour dit ; nulle après quatre-vingt-dix jours. */
export function integration(debut: string, jour: string): { rang: number; titre: string; objectif: string } | null {
  const rang = Math.round((Date.parse(jour) - Date.parse(debut)) / 86_400_000) + 1;
  if (rang < 1 || rang > 90) return null;
  return { rang, ...ETAPES_INTEGRATION[Math.ceil(rang / 30) - 1] };
}

/** Durée d'étude d'un projet avant démarrage : plans, métré, DQE, déboursé sec. */
export const ETUDE_JOURS = 15;

/** Le lundi de la semaine du jour. */
export const lundi = (jour: string): string => ajouterJours(jour, 1 - jourSemaine(jour));

/** `n` jours ouvrés (lundi à vendredi) avant le jour donné. */
export function joursOuvresAvant(jour: string, n: number): string {
  let d = jour;
  for (let reste = n; reste > 0; ) {
    d = ajouterJours(d, -1);
    if (jourSemaine(d) <= 5) reste--;
  }
  return d;
}
