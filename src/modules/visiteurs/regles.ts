/**
 * Visiteurs : les règles, sans base ni React.
 *
 * Chaque point d'accueil — siège, chantier, site minier — tient son
 * registre ; la direction les voit tous. Une visite naît ATTENDUE (rendez-vous
 * annoncé à l'avance) ou directement PRÉSENTE (arrivée sans rendez-vous),
 * puis SORTIE ; un rendez-vous qui ne vient pas s'ANNULE.
 *
 * Données personnelles (loi n° 2013-450, ARTCI) : les photos de la pièce
 * d'identité et du visiteur s'effacent d'elles-mêmes trois mois après la
 * visite. Le registre — nom, heures, motif, personne visitée — reste.
 */

export const STATUTS_VISITE = ["attendue", "presente", "sortie", "annulee"] as const;
export type StatutVisite = (typeof STATUTS_VISITE)[number];

export const LIBELLE_STATUT: Record<StatutVisite, string> = {
  attendue: "Attendu",
  presente: "Sur place",
  sortie: "Sorti",
  annulee: "Annulé",
};

/** Mois pendant lesquels les photos se conservent après la visite. */
export const CONSERVATION_PHOTOS_MOIS = 3;

/** Pièces d'identité reçues à l'accueil, en Côte d'Ivoire. */
export const PIECES_IDENTITE = {
  cni: "Carte nationale d'identité",
  passeport: "Passeport",
  permis: "Permis de conduire",
  consulaire: "Carte consulaire",
  sejour: "Carte de résident",
  attestation: "Attestation d'identité",
  professionnelle: "Carte professionnelle",
  autre: "Autre pièce",
} as const;
export type TypePiece = keyof typeof PIECES_IDENTITE;

export function typePieceValide(valeur: unknown): valeur is TypePiece {
  return typeof valeur === "string" && Object.hasOwn(PIECES_IDENTITE, valeur);
}

/** Côtés photographiés d'une visite. */
export const COTES_PHOTO = ["recto", "verso", "visiteur"] as const;
export type CotePhoto = (typeof COTES_PHOTO)[number];

/** Une photo prise par l'appareil : JPEG ou WebP, 4 Mo au plus après compression dans le navigateur. */
export const TYPES_PHOTO = new Set(["image/jpeg", "image/webp", "image/png"]);
export const TAILLE_MAX_PHOTO = 4 * 1024 * 1024;

/**
 * Le jour où les photos d'une visite doivent avoir disparu : trois mois
 * civils après le jour de la visite (le 31 mai donne le 31 août ; le
 * 30 novembre, le 28 ou 29 février).
 */
export function effacementDes(visiteLe: Date, mois = CONSERVATION_PHOTOS_MOIS): Date {
  const d = new Date(visiteLe.getTime());
  const jour = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + mois);
  const dernier = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(jour, dernier));
  return d;
}

/** Vrai si les photos de cette visite ont dépassé leur durée de conservation. */
export function photosEchues(visiteLe: Date, maintenant: Date): boolean {
  return effacementDes(visiteLe).getTime() <= maintenant.getTime();
}

/** Les passages permis d'un statut à l'autre. */
const PASSAGES: Record<StatutVisite, readonly StatutVisite[]> = {
  attendue: ["presente", "annulee"],
  presente: ["sortie"],
  sortie: [],
  annulee: [],
};

export function passagePermis(de: StatutVisite, vers: StatutVisite): boolean {
  return PASSAGES[de].includes(vers);
}

/** Durée sur place, en minutes entières ; jusqu'à maintenant si le visiteur n'est pas sorti. */
export function dureeMinutes(arrivee: Date, sortie: Date | null, maintenant: Date): number {
  return Math.max(0, Math.floor(((sortie ?? maintenant).getTime() - arrivee.getTime()) / 60_000));
}

/** « 45 min », « 2 h 05 ». */
export function dureeLisible(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

export interface SaisieVisite {
  nom: string;
  telephone: string;
  societe: string;
  motif: string;
  typePiece: string;
  numeroPiece: string;
}

export const LONGUEURS = { nom: 120, telephone: 30, societe: 120, motif: 300, numeroPiece: 40 } as const;

/** Ce qui empêche d'enregistrer une visite, ou null. */
export function refusSaisie(s: SaisieVisite, options: { pieceExigee: boolean }): string | null {
  if (s.nom.trim().length < 2) return "Indiquez le nom du visiteur.";
  if (s.motif.trim().length < 2) return "Indiquez le motif de la visite.";
  for (const [champ, max] of Object.entries(LONGUEURS) as [keyof typeof LONGUEURS, number][]) {
    if (s[champ].trim().length > max) return `Le champ « ${champ} » dépasse ${max} caractères.`;
  }
  if (options.pieceExigee) {
    if (!typePieceValide(s.typePiece)) return "Choisissez la pièce d'identité présentée.";
    if (s.numeroPiece.trim().length < 3) return "Indiquez le numéro de la pièce d'identité.";
  } else if (s.typePiece && !typePieceValide(s.typePiece)) {
    return "Pièce d'identité inconnue.";
  }
  return null;
}

/** Numéro de visite : `V-2026-00042`, compteur remis à zéro chaque année. */
export function formatNumeroVisite(annee: number): { cle: string; prefix: string; padding: number; periode: string } {
  return { cle: "visite", prefix: `V-${annee}-`, padding: 5, periode: String(annee) };
}

/** Initiales d'un nom, pour le badge sans photo. */
export function initiales(nom: string): string {
  return nom
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((m) => m[0]?.toUpperCase() ?? "")
    .join("");
}

/** Jour, heure d'arrivée et heure de départ saisis à l'accueil, tels quels. */
export interface SaisieHoraires {
  /** AAAA-MM-JJ ; vide = aujourd'hui. */
  jour: string;
  /** HH:MM ; vide = maintenant, pour une arrivée du jour. */
  arrivee: string;
  /** HH:MM ; vide = pas encore sorti. */
  depart: string;
}

export type Horaires =
  | { ok: true; jour: string; arrivee: string; depart: string | null; /** Visite reprise après coup (cahier papier) : ni pièce exigée, ni personne visitée prévenue. */ reprise: boolean }
  | { ok: false; message: string };

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Lit les horaires d'une visite saisie à l'accueil. Une arrivée du jour sans
 * heure part de maintenant, comme avant. Une visite passée — reprise du
 * cahier de l'accueil — porte son jour, son heure d'arrivée et son heure de
 * départ ; une visite du jour peut aussi être saisie déjà sortie.
 */
export function horairesVisite(s: SaisieHoraires, aujourdhui: string, maintenant: string): Horaires {
  const jour = s.jour.trim() || aujourdhui;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) return { ok: false, message: "Date de la visite invalide." };
  if (jour > aujourdhui) return { ok: false, message: "Une visite à venir s'annonce dans « Rendez-vous »." };
  const arriveeSaisie = s.arrivee.trim();
  const depart = s.depart.trim() || null;
  if (arriveeSaisie && !HEURE.test(arriveeSaisie)) return { ok: false, message: "Heure d'arrivée au format HH:MM." };
  if (depart && !HEURE.test(depart)) return { ok: false, message: "Heure de départ au format HH:MM." };
  const passe = jour < aujourdhui;
  if (passe && !arriveeSaisie) return { ok: false, message: "Indiquez l'heure d'arrivée de cette visite passée." };
  if (passe && !depart) return { ok: false, message: "Indiquez l'heure de départ de cette visite passée." };
  const arrivee = arriveeSaisie || maintenant;
  if (!passe && arrivee > maintenant) return { ok: false, message: "L'heure d'arrivée n'est pas encore passée." };
  if (!passe && depart && depart > maintenant) return { ok: false, message: "L'heure de départ n'est pas encore passée." };
  if (depart && depart < arrivee) return { ok: false, message: "Le départ ne peut pas précéder l'arrivée." };
  return { ok: true, jour, arrivee, depart, reprise: passe || depart !== null };
}
