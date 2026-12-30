/**
 * Relation client : les règles, sans base ni React.
 *
 * Une AFFAIRE (`AFF-AAAA-NNNNN`) est une vente espérée auprès d'un client,
 * ou d'un prospect pas encore client. Elle avance d'étape en étape —
 * découverte, proposition, négociation — jusqu'à gagnée ou perdue (avec le
 * motif). Son montant pondéré (montant × probabilité) fait la prévision des
 * ventes.
 *
 * Un ÉCHANGE est un contact noté sur la fiche du client : visite, appel,
 * WhatsApp… Réalisé, il porte son compte rendu ; planifié, c'est un rappel de
 * suivi, posé dans la cloche de son responsable le jour venu.
 *
 * Un DEVIS envoyé et resté sans réponse se relance au bout de
 * `delaiRelanceDevisJours` jours ouvrés (feuille de route commerciale).
 */

import { percentOf } from "@/lib/money";
import { parametre } from "@/lib/parametres";

export const ETAPES = ["decouverte", "proposition", "negociation", "gagnee", "perdue"] as const;
export type Etape = (typeof ETAPES)[number];

/** Les étapes d'une affaire en cours, dans l'ordre du tableau. */
export const ETAPES_OUVERTES = ["decouverte", "proposition", "negociation"] as const satisfies readonly Etape[];

export const LIBELLE_ETAPE: Record<Etape, string> = {
  decouverte: "Découverte",
  proposition: "Proposition",
  negociation: "Négociation",
  gagnee: "Gagnée",
  perdue: "Perdue",
};

/** Chance de signer proposée à chaque étape ; le commercial la corrige s'il en sait plus. */
export const PROBABILITE_ETAPE: Record<Etape, number> = {
  decouverte: 20,
  proposition: 50,
  negociation: 75,
  gagnee: 100,
  perdue: 0,
};

const dans = <T extends string>(liste: readonly T[], v: unknown): v is T => typeof v === "string" && (liste as readonly string[]).includes(v);
export const estEtape = (v: unknown): v is Etape => dans(ETAPES, v);
export const estOuverte = (e: Etape): boolean => e !== "gagnee" && e !== "perdue";

/**
 * Où peut aller une affaire. Une affaire gagnée est close : la suite se passe
 * dans les factures. Une perdue se rouvre — le budget revient parfois.
 */
export function passageEtapePermis(de: Etape, vers: Etape): boolean {
  if (de === vers) return true;
  if (de === "gagnee") return false;
  if (de === "perdue") return vers === "decouverte" || vers === "proposition" || vers === "negociation";
  return true;
}

/** Probabilité retenue en changeant d'étape : celle de l'étape, sauf gagnée (100) et perdue (0). */
export function probabiliteApres(vers: Etape, actuelle: number): number {
  if (vers === "gagnee" || vers === "perdue") return PROBABILITE_ETAPE[vers];
  return Math.max(actuelle, PROBABILITE_ETAPE[vers]);
}

/** Montant pondéré, en francs entiers : 1 000 000 F à 75 % donnent 750 000 F. */
export const pondere = (montant: number, probabilite: number): number => percentOf(montant, probabilite);

export function formatNumeroAffaire(annee: number): { cle: string; prefix: string; padding: number; periode: string } {
  return { cle: "affaire", prefix: `AFF-${annee}-`, padding: 5, periode: String(annee) };
}

export interface AffaireBilan {
  etape: Etape;
  montant: number;
  probabilite: number;
  dateCloturePrevue: string | null;
  /** Jour de clôture effective (gagnée ou perdue), `AAAA-MM-JJ`. */
  closeLe: string | null;
}

export interface ColonneBilan {
  nombre: number;
  montant: number;
  pondere: number;
}

export interface BilanPipeline {
  parEtape: Record<Etape, ColonneBilan>;
  /** Affaires en cours : nombre, montant et pondéré. */
  ouvert: ColonneBilan;
  /** Gagnées dans l'année de `aujourdhui`. */
  gagneAnnee: ColonneBilan;
  /** Gagnées / (gagnées + perdues), en pourcentage entier ; nul sans affaire close. */
  tauxReussite: number | null;
  /** Affaires en cours dont la date de clôture prévue est passée. */
  enRetard: number;
}

const vide = (): ColonneBilan => ({ nombre: 0, montant: 0, pondere: 0 });

/** Le tableau des affaires, résumé. En entiers de bout en bout. */
export function bilanPipeline(affaires: readonly AffaireBilan[], aujourdhui: string): BilanPipeline {
  const parEtape = Object.fromEntries(ETAPES.map((e) => [e, vide()])) as Record<Etape, ColonneBilan>;
  const ouvert = vide();
  const gagneAnnee = vide();
  let enRetard = 0;
  const annee = aujourdhui.slice(0, 4);
  for (const a of affaires) {
    const p = pondere(a.montant, a.probabilite);
    const c = parEtape[a.etape];
    c.nombre += 1;
    c.montant += a.montant;
    c.pondere += p;
    if (estOuverte(a.etape)) {
      ouvert.nombre += 1;
      ouvert.montant += a.montant;
      ouvert.pondere += p;
      if (a.dateCloturePrevue && a.dateCloturePrevue < aujourdhui) enRetard += 1;
    } else if (a.etape === "gagnee" && a.closeLe?.slice(0, 4) === annee) {
      gagneAnnee.nombre += 1;
      gagneAnnee.montant += a.montant;
      gagneAnnee.pondere += a.montant;
    }
  }
  const closes = parEtape.gagnee.nombre + parEtape.perdue.nombre;
  return {
    parEtape,
    ouvert,
    gagneAnnee,
    tauxReussite: closes === 0 ? null : Math.floor((parEtape.gagnee.nombre * 100) / closes),
    enRetard,
  };
}

export interface MoisPrevision extends ColonneBilan {
  /** `AAAA-MM`, ou `retard` pour les dates passées, ou `sans_date`. */
  mois: string;
}

/**
 * La prévision des ventes : les affaires en cours rangées par mois de
 * clôture prévue. Les dates passées vont dans « en retard », les affaires
 * sans date à part : ni l'une ni l'autre ne doit gonfler un mois à venir.
 */
export function previsionParMois(affaires: readonly AffaireBilan[], aujourdhui: string): MoisPrevision[] {
  const parMois = new Map<string, ColonneBilan>();
  for (const a of affaires) {
    if (!estOuverte(a.etape)) continue;
    const cle = !a.dateCloturePrevue ? "sans_date" : a.dateCloturePrevue < aujourdhui ? "retard" : a.dateCloturePrevue.slice(0, 7);
    const c = parMois.get(cle) ?? vide();
    c.nombre += 1;
    c.montant += a.montant;
    c.pondere += pondere(a.montant, a.probabilite);
    parMois.set(cle, c);
  }
  const rang = (m: string) => (m === "retard" ? "0" : m === "sans_date" ? "9" : `1${m}`);
  return [...parMois.entries()].map(([mois, c]) => ({ mois, ...c })).sort((x, y) => rang(x.mois).localeCompare(rang(y.mois)));
}

export interface EtageEntonnoir {
  libelle: string;
  nombre: number;
  /** Part de l'étage précédent qui l'atteint, en pourcentage entier ; nul pour le premier. */
  taux: number | null;
}

/**
 * L'entonnoir de la prospection : des prospects approchés jusqu'aux clients
 * gagnés. Un prospect perdu a été contacté ; seul « à contacter » ne l'a pas
 * été.
 */
export function entonnoirProspection(statuts: readonly string[]): EtageEntonnoir[] {
  const total = statuts.length;
  const contactes = statuts.filter((s) => s !== "a_contacter").length;
  const interesses = statuts.filter((s) => s === "interesse" || s === "converti").length;
  const convertis = statuts.filter((s) => s === "converti").length;
  const etages = [
    { libelle: "Prospects", nombre: total },
    { libelle: "Contactés", nombre: contactes },
    { libelle: "Intéressés", nombre: interesses },
    { libelle: "Devenus clients", nombre: convertis },
  ];
  return etages.map((e, i) => ({ ...e, taux: i === 0 ? null : tauxEntier(e.nombre, etages[i - 1].nombre) }));
}

/**
 * L'entonnoir des affaires. Sans historique des étapes, une affaire compte à
 * l'étape où elle est et à toutes celles d'avant ; une perdue compte comme
 * entrée seulement.
 */
export function entonnoirAffaires(etapes: readonly Etape[]): EtageEntonnoir[] {
  const rang: Record<Etape, number> = { decouverte: 0, proposition: 1, negociation: 2, gagnee: 3, perdue: 0 };
  const atteint = (n: number) => etapes.filter((e) => rang[e] >= n).length;
  const etages = [
    { libelle: "Affaires ouvertes", nombre: etapes.length },
    { libelle: "Proposition remise", nombre: atteint(1) },
    { libelle: "En négociation", nombre: atteint(2) },
    { libelle: "Gagnées", nombre: atteint(3) },
  ];
  return etages.map((e, i) => ({ ...e, taux: i === 0 ? null : tauxEntier(e.nombre, etages[i - 1].nombre) }));
}

/** Pourcentage entier arrondi par défaut ; nul si la base est vide. */
export function tauxEntier(part: number, base: number): number | null {
  return base <= 0 ? null : Math.floor((part * 100) / base);
}

// ------------------------------------------------------------- échanges

export const STATUTS_ECHANGE = ["prevue", "realisee", "annulee"] as const;
export type StatutEchange = (typeof STATUTS_ECHANGE)[number];
export const LIBELLE_STATUT_ECHANGE: Record<StatutEchange, string> = { prevue: "À faire", realisee: "Fait", annulee: "Annulé" };

/** Sans contact depuis ce nombre de jours, un client est signalé « à reprendre ». */
export const sansContactJours = (): number => parametre("sansContactJours");

/** Jours entre deux dates `AAAA-MM-JJ` (fin - début). */
export function joursDepuis(depuis: string, aujourdhui: string): number {
  return Math.round((Date.parse(`${aujourdhui}T00:00:00Z`) - Date.parse(`${depuis}T00:00:00Z`)) / 86_400_000);
}

/** Vrai si le client n'a eu aucun contact noté depuis `sansContactJours` jours, ou jamais. */
export function sansContact(dernierContact: string | null, aujourdhui: string, jours = sansContactJours()): boolean {
  return dernierContact === null || joursDepuis(dernierContact, aujourdhui) >= jours;
}

/** Un suivi planifié dont le jour est passé. */
export const suiviEnRetard = (e: { statut: StatutEchange; dateEchange: string }, aujourdhui: string): boolean => e.statut === "prevue" && e.dateEchange < aujourdhui;

// ------------------------------------------------------------ étiquettes

export const ETIQUETTES_MAX = 10;
export const LONGUEUR_ETIQUETTE_MAX = 30;

/**
 * Étiquettes saisies d'un trait (« VIP, mutuelle ; Plateau ») ou en liste :
 * espaces resserrés, doublons écartés sans tenir compte des majuscules ni des
 * accents, au plus `ETIQUETTES_MAX` de `LONGUEUR_ETIQUETTE_MAX` caractères.
 */
export function normaliserEtiquettes(brut: string | readonly string[]): string[] {
  const morceaux = typeof brut === "string" ? brut.split(/[,;\n]/) : brut;
  const vues = new Set<string>();
  const resultat: string[] = [];
  for (const m of morceaux) {
    const e = m.replace(/\s+/g, " ").trim().slice(0, LONGUEUR_ETIQUETTE_MAX).trim();
    if (!e) continue;
    const cle = cleEtiquette(e);
    if (vues.has(cle)) continue;
    vues.add(cle);
    resultat.push(e);
    if (resultat.length === ETIQUETTES_MAX) break;
  }
  return resultat;
}

/** Clé de comparaison d'une étiquette : sans accents ni majuscules. */
export const cleEtiquette = (e: string): string =>
  e
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

// ------------------------------------------------------------ devis

/** Un devis envoyé reste sans réponse ce nombre de jours OUVRÉS (lundi à vendredi) avant d'être signalé à relancer. */
export const delaiRelanceDevisJours = (): number => parametre("relanceDevisJours");

/** Le jour situé `n` jours ouvrés avant `jour` : 5 jours ouvrés avant un mardi, c'est le mardi d'avant. */
export function reculerJoursOuvres(jour: string, n: number): string {
  const d = new Date(`${jour}T00:00:00Z`);
  for (let reste = n; reste > 0; ) {
    d.setUTCDate(d.getUTCDate() - 1);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) reste--;
  }
  return d.toISOString().slice(0, 10);
}

/** Un devis envoyé ou relancé ce jour-là, ou avant, est à relancer aujourd'hui. */
export const limiteRelanceDevis = (aujourdhui: string): string => reculerJoursOuvres(aujourdhui, delaiRelanceDevisJours());

export interface DevisRelance {
  nature: string;
  statut: string;
  /** Jour de la pièce, `AAAA-MM-JJ`. */
  datePiece: string;
  /** Jour de la dernière relance, `AAAA-MM-JJ`, ou nul. */
  derniereRelance: string | null;
}

/**
 * Un devis émis (ni accepté, ni refusé, ni facturé) depuis au moins
 * `delaiRelanceDevisJours` jours ouvrés, et pas relancé depuis autant.
 */
export function devisARelancer(d: DevisRelance, aujourdhui: string): boolean {
  if (d.nature !== "devis" || d.statut !== "emise") return false;
  const limite = limiteRelanceDevis(aujourdhui);
  return d.datePiece <= limite && (d.derniereRelance === null || d.derniereRelance <= limite);
}
