/**
 * Cabinets consultants : les règles, sans base ni React.
 *
 * Un cabinet (comptable, QHSE, juridique…) SUIT l'entreprise dans la durée,
 * sous contrat. Il se distingue du prestataire, appelé pour une prestation
 * puis payé : ce qu'on attend de lui, ce sont des rapports et des
 * recommandations, et ce qui compte est qu'elles soient appliquées.
 *
 * Le cabinet n'a pas de compte dans l'application : l'équipe tient le suivi.
 * Ses factures passent par Achats, comme celles de tout fournisseur.
 */

export const DOMAINES = {
  comptabilite: "Comptabilité et fiscalité",
  qhse: "QHSE",
  juridique: "Juridique",
  audit: "Audit",
  rh: "Ressources humaines",
  informatique: "Informatique",
  etudes: "Études techniques",
  assurance: "Assurance",
  autre: "Autre domaine",
} as const;
export type Domaine = keyof typeof DOMAINES;

export const PERIODICITES = { mois: "par mois", trimestre: "par trimestre", an: "par an", mission: "par mission" } as const;
export type Periodicite = keyof typeof PERIODICITES;

export const STATUTS_MISSION = { prevue: "Prévue", en_cours: "En cours", terminee: "Terminée", annulee: "Annulée" } as const;
export type StatutMission = keyof typeof STATUTS_MISSION;

/** Terminée et annulée sont des fins. */
export const SUITES_MISSION: Record<StatutMission, readonly StatutMission[]> = {
  prevue: ["en_cours", "terminee", "annulee"],
  en_cours: ["terminee", "annulee"],
  terminee: [],
  annulee: [],
};

export const GENRES_RENCONTRE = { visite: "Visite", reunion: "Réunion", audit: "Audit" } as const;
export type GenreRencontre = keyof typeof GENRES_RENCONTRE;

export const GENRES_PIECE = { rapport: "Rapport", contrat: "Contrat", autre: "Autre pièce" } as const;
export type GenrePiece = keyof typeof GENRES_PIECE;

export const PRIORITES = { haute: "Priorité haute", normale: "Priorité normale", basse: "Priorité basse" } as const;
export type Priorite = keyof typeof PRIORITES;

export const STATUTS_RECOMMANDATION = { a_faire: "À appliquer", faite: "Appliquée", ecartee: "Écartée" } as const;
export type StatutRecommandation = keyof typeof STATUTS_RECOMMANDATION;

export const TEXTE_MAX = 4000;

export const estCle = <T extends object>(table: T, v: unknown): v is keyof T => typeof v === "string" && Object.hasOwn(table, v);

export interface ActeurConsultants {
  userId: string;
  /** Voit tous les cabinets. */
  consulter: boolean;
  /** Tient les fiches, voit les contrats et les honoraires. */
  gerer: boolean;
}

/** Le responsable d'une recommandation la déclare appliquée ; l'écarter engage l'entreprise, donc revient à qui tient les cabinets. */
export function peutRepondre(a: ActeurConsultants, responsableUserId: string | null, vers: StatutRecommandation): boolean {
  return a.gerer || (vers === "faite" && responsableUserId === a.userId);
}

/** Jours pleins de `aujourdhui` à `jour`, dates ISO ; négatif une fois la date passée. */
export const joursJusqua = (jour: string, aujourdhui: string): number => Math.round((Date.parse(jour) - Date.parse(aujourdhui)) / 86_400_000);

export type EtatContrat = "sans_terme" | "en_cours" | "bientot" | "expire";

export function etatContrat(fin: string | null, aujourdhui: string, preavis: number): EtatContrat {
  if (!fin) return "sans_terme";
  const reste = joursJusqua(fin, aujourdhui);
  return reste < 0 ? "expire" : reste <= preavis ? "bientot" : "en_cours";
}

export const enRetard = (echeance: string | null, ouverte: boolean, aujourdhui: string): boolean => ouverte && echeance !== null && echeance < aujourdhui;

/** En retard d'abord, puis par échéance ; sans échéance, la priorité départage. */
export function trierRecommandations<R extends { statut: StatutRecommandation; echeance: string | null; priorite: Priorite }>(liste: readonly R[]): R[] {
  const rang = { haute: 0, normale: 1, basse: 2 };
  return [...liste].sort(
    (a, b) =>
      Number(a.statut !== "a_faire") - Number(b.statut !== "a_faire") ||
      (a.echeance ?? "9999").localeCompare(b.echeance ?? "9999") ||
      rang[a.priorite] - rang[b.priorite],
  );
}

export const formatNumeroMission = (annee: number) => ({ cle: "mission_consultant", prefix: `MC-${annee}-`, padding: 5, periode: String(annee) });
