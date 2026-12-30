import type { Droit } from "@/lib/droits/catalogue";
import type { ResultatRapport } from "@/lib/rapports/types";
import { totaux } from "@/lib/rapports/types";
import { parametre } from "@/lib/parametres";

/**
 * Dossier mensuel remis à la direction : les neuf pièces fixées par le
 * programme comptable 2027. Huit états tirés des rapports de la plateforme,
 * puis la note de recommandations du comptable. Règle : « aucun mois sans
 * rapport financier ».
 *
 * Ce fichier ne dépend pas de la base : il se teste seul.
 */

export interface SectionDossier {
  numero: number;
  titre: string;
  /** Clés des rapports qui la composent, dans l'ordre. */
  rapports: readonly string[];
  /** Droit exigé en plus de la consultation de la comptabilité : la paie seule. */
  droit?: Droit;
}

export const SECTIONS_DOSSIER: readonly SectionDossier[] = [
  { numero: 1, titre: "Recettes et dépenses", rapports: ["recettes-et-depenses"] },
  { numero: 2, titre: "Trésorerie", rapports: ["tresorerie-par-compte"] },
  { numero: 3, titre: "Créances clients", rapports: ["creances-anciennete"] },
  { numero: 4, titre: "Dettes fournisseurs", rapports: ["dettes-anciennete"] },
  { numero: 5, titre: "État financier par chantier", rapports: ["rentabilite-par-chantier"] },
  { numero: 6, titre: "Achats et consommations de matériaux", rapports: ["achats-par-fournisseur", "mouvements-stock-par-article"] },
  { numero: 7, titre: "Paie et charges sociales", rapports: ["masse-salariale"], droit: "personnes.paie.preparer" },
  { numero: 8, titre: "Obligations fiscales et sociales", rapports: ["obligations-fiscales"] },
];

/** Les sections qu'une session peut lire : un total de stock ou de créances se lit déjà en comptabilité. */
export const sectionOuverte = (s: SectionDossier, droits: ReadonlySet<Droit>): boolean => s.droit === undefined || droits.has(s.droit);

export const NUMERO_NOTE = 9;
export const TITRE_NOTE = "Note de recommandations du comptable";

/** Un état du dossier. `resultat` est nul quand il n'a pas pu être calculé. */
export interface EtatDossier {
  cle: string;
  titre: string;
  resultat: ResultatRapport | null;
}

/** États figés à la transmission, par clé de rapport. */
export type ContenuDossier = EtatDossier[];

/** Premier mois couvert par le programme : aucun rappel avant lui. */
export const PREMIER_MOIS_RAPPELE = "2027-01";
/** Jour du mois suivant à partir duquel le comptable est relancé, puis chaque semaine. */
export const jourRappel = (): number => parametre("rappelDossierJour");
/** Dernier jour, le mois suivant, pour transmettre sans retard. */
export const jourLimite = (): number => parametre("limiteDossierJour");
export const NOTE_MIN = 20;
export const NOTE_MAX = 8_000;

const MOIS = /^\d{4}-(0[1-9]|1[0-2])$/;
export const moisValide = (mois: string): boolean => MOIS.test(mois);

export function moisDecale(mois: string, ecart: number): string {
  const [a, m] = mois.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + ecart, 1)).toISOString().slice(0, 7);
}

export function bornesDuMois(mois: string): { du: string; au: string } {
  const [a, m] = mois.split("-").map(Number);
  return { du: `${mois}-01`, au: new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10) };
}

/** Date limite de transmission du dossier d'un mois. */
export const echeanceDossier = (mois: string): string => `${moisDecale(mois, 1)}-${String(jourLimite()).padStart(2, "0")}`;

export type SituationDossier = "transmis" | "en_cours" | "a_transmettre" | "en_retard";

export function situationDossier(mois: string, transmis: boolean, aujourdhui: string): SituationDossier {
  if (transmis) return "transmis";
  if (mois >= aujourdhui.slice(0, 7)) return "en_cours";
  return aujourdhui > echeanceDossier(mois) ? "en_retard" : "a_transmettre";
}

/** Le mois à rappeler aujourd'hui, ou `null` : le mois précédent, à partir du 5. */
export function moisARappeler(aujourdhui: string): string | null {
  const mois = moisDecale(aujourdhui.slice(0, 7), -1);
  return mois >= PREMIER_MOIS_RAPPELE && Number(aujourdhui.slice(8, 10)) >= jourRappel() ? mois : null;
}

/** Pourquoi le dossier ne peut pas encore partir ; nul s'il le peut. */
export function refusTransmission(mois: string, note: string, aujourdhui: string): string | null {
  if (mois >= aujourdhui.slice(0, 7)) return "Le mois n'est pas terminé : son dossier se transmet à partir du 1er du mois suivant.";
  if (note.trim().length < NOTE_MIN) return "Rédigez d'abord la note de recommandations : c'est la neuvième pièce du dossier.";
  return null;
}

/** Les mois à présenter, du plus récent au plus ancien, `max` au plus. */
export function moisPresentes(premier: string, aujourdhui: string, max = 24): string[] {
  const liste: string[] = [];
  for (let m = aujourdhui.slice(0, 7); m >= premier && liste.length < max; m = moisDecale(m, -1)) liste.push(m);
  return liste.length > 0 ? liste : [aujourdhui.slice(0, 7)];
}

export interface ChiffreCle {
  libelle: string;
  montant: number;
}

/** Les six chiffres de tête, relus dans les états eux-mêmes : ils ne peuvent pas les contredire. */
export function chiffresCles(contenu: ContenuDossier): ChiffreCle[] {
  const somme = (cle: string, colonne: string): number | null => {
    const r = contenu.find((e) => e.cle === cle)?.resultat;
    return r ? (totaux(r)[colonne] ?? 0) : null;
  };
  const recettes = somme("recettes-et-depenses", "recettes");
  const depenses = somme("recettes-et-depenses", "depenses");
  const lignes: [string, number | null][] = [
    ["Recettes", recettes],
    ["Dépenses", depenses],
    ["Résultat du mois", recettes === null || depenses === null ? null : recettes - depenses],
    ["Trésorerie", somme("tresorerie-par-compte", "cloture")],
    ["Créances clients", somme("creances-anciennete", "total")],
    ["Dettes fournisseurs", somme("dettes-anciennete", "total")],
  ];
  return lignes.flatMap(([libelle, montant]) => (montant === null ? [] : [{ libelle, montant }]));
}
