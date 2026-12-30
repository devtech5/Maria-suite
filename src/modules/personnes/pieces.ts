/**
 * Dossier du collaborateur : ce que chaque pièce porte, et ce qu'elle dit du dossier.
 *
 * Fichier sans dépendance (le plafond de taille non plus) : lu par le serveur (validation, alertes) et par le
 * navigateur (formulaire qui n'affiche que les champs de la nature choisie).
 *
 * Une pièce n'est pas qu'un fichier. Une CNI a un numéro et une date de fin de
 * validité ; un permis, ses catégories ; un RIB, sa banque. Ce sont ces
 * données — pas le scan — qui permettent de prévenir qu'un permis expire le
 * mois prochain, ou de retrouver le compte où verser un salaire.
 */

import { TAILLE_MAX_FICHIER } from "@/lib/taille-fichiers";
import { parametre } from "@/lib/parametres";

export const NATURES_PIECE = [
  "cni",
  "passeport",
  "cmu",
  "permis",
  "casier_judiciaire",
  "assurance",
  "extrait_naissance",
  "certificat_medical",
  "diplome",
  "rib",
  "cv",
  "lettre_motivation",
  "autre",
  "contrat_travail",
  "reglement_interieur",
  "carte_consulaire",
  "certificat_residence",
] as const;

export type NaturePiece = (typeof NATURES_PIECE)[number];

export interface DefinitionPiece {
  libelle: string;
  /** Libellé du numéro, s'il en a un : « N° de la carte », « IBAN ou n° de compte ». */
  numero?: string;
  /** Qui l'a délivrée : autorité, banque, assureur, établissement. */
  organisme?: string;
  /** Précision propre à la nature : catégories du permis, intitulé du diplôme. */
  precision?: string;
  delivrance: boolean;
  /** Libellé de la date de délivrance, s'il diffère : « Signé le ». */
  libelleDelivrance?: string;
  /** La pièce a une fin de validité, à surveiller. */
  expiration: boolean;
  /** Libellé de la fin de validité, s'il diffère : « Terme du contrat ». */
  libelleExpiration?: string;
  /** Une pièce sans fichier n'a pas de sens : un CV est un document. */
  fichierRequis: boolean;
  /**
   * Une seule pièce en cours par collaborateur : la nouvelle CNI remplace l'ancienne.
   * Faux pour ce qui s'accumule — diplômes, pièces diverses.
   */
  remplacable: boolean;
  /** Groupe d'affichage. */
  groupe: "contrat" | "identite" | "social" | "banque" | "recrutement" | "autre";
}

export const PIECES: Record<NaturePiece, DefinitionPiece> = {
  // Le contrat signé, numérisé : il s'accumule (contrat, avenants,
  // renouvellements) au lieu de se remplacer, et son terme se surveille.
  contrat_travail: {
    libelle: "Contrat de travail",
    numero: "N° du contrat",
    precision: "Contrat, avenant ou renouvellement",
    delivrance: true,
    libelleDelivrance: "Signé le",
    expiration: true,
    libelleExpiration: "Terme du contrat (vide pour un CDI)",
    fichierRequis: true,
    remplacable: false,
    groupe: "contrat",
  },
  // Le règlement intérieur signé par le collaborateur, numérisé : une
  // version par signature, elles s'accumulent.
  reglement_interieur: {
    libelle: "Règlement intérieur signé",
    precision: "Version (numéro ou date d'effet)",
    delivrance: true,
    libelleDelivrance: "Signé le",
    expiration: false,
    fichierRequis: true,
    remplacable: false,
    groupe: "contrat",
  },
  cni: { libelle: "Carte nationale d'identité", numero: "N° de la carte", organisme: "Délivrée par", delivrance: true, expiration: true, fichierRequis: false, remplacable: true, groupe: "identite" },
  passeport: { libelle: "Passeport", numero: "N° du passeport", organisme: "Délivré par", delivrance: true, expiration: true, fichierRequis: false, remplacable: true, groupe: "identite" },
  carte_consulaire: { libelle: "Carte consulaire", numero: "N° de la carte", organisme: "Consulat ou ambassade", delivrance: true, expiration: true, fichierRequis: false, remplacable: true, groupe: "identite" },
  permis: { libelle: "Permis de conduire", numero: "N° du permis", precision: "Catégories", delivrance: true, expiration: true, fichierRequis: false, remplacable: true, groupe: "identite" },
  extrait_naissance: { libelle: "Extrait d'acte de naissance", numero: "N° de l'acte", organisme: "Mairie ou sous-préfecture", delivrance: true, expiration: true, libelleExpiration: "Valable jusqu'au (si l'on en exige un récent)", fichierRequis: false, remplacable: true, groupe: "identite" },
  certificat_residence: { libelle: "Certificat de résidence", organisme: "Mairie, sous-préfecture ou commissariat", delivrance: true, expiration: true, fichierRequis: false, remplacable: true, groupe: "identite" },
  casier_judiciaire: { libelle: "Casier judiciaire", organisme: "Tribunal", delivrance: true, expiration: true, fichierRequis: false, remplacable: true, groupe: "identite" },
  cmu: { libelle: "Carte CMU", numero: "N° CMU", delivrance: true, expiration: true, fichierRequis: false, remplacable: true, groupe: "social" },
  assurance: { libelle: "Assurance", numero: "N° de police", organisme: "Assureur", precision: "Garantie (santé, accident…)", delivrance: true, expiration: true, fichierRequis: false, remplacable: false, groupe: "social" },
  certificat_medical: { libelle: "Certificat médical", organisme: "Médecin ou centre", delivrance: true, expiration: true, fichierRequis: false, remplacable: true, groupe: "social" },
  rib: { libelle: "RIB", numero: "IBAN ou n° de compte", organisme: "Banque", precision: "Titulaire du compte", delivrance: false, expiration: false, fichierRequis: false, remplacable: true, groupe: "banque" },
  cv: { libelle: "CV", delivrance: false, expiration: false, fichierRequis: true, remplacable: true, groupe: "recrutement" },
  lettre_motivation: { libelle: "Lettre de motivation", delivrance: false, expiration: false, fichierRequis: true, remplacable: true, groupe: "recrutement" },
  diplome: { libelle: "Diplôme", precision: "Intitulé du diplôme", organisme: "Établissement", delivrance: true, expiration: false, fichierRequis: false, remplacable: false, groupe: "recrutement" },
  autre: { libelle: "Autre pièce", precision: "Nom de la pièce", numero: "Numéro", delivrance: true, expiration: true, fichierRequis: false, remplacable: false, groupe: "autre" },
};

export const GROUPES_PIECE: { cle: DefinitionPiece["groupe"]; libelle: string }[] = [
  { cle: "contrat", libelle: "Contrat et règlement intérieur" },
  { cle: "identite", libelle: "Identité" },
  { cle: "social", libelle: "Santé et assurance" },
  { cle: "banque", libelle: "Banque" },
  { cle: "recrutement", libelle: "Recrutement" },
  { cle: "autre", libelle: "Autres pièces" },
];
/** En deçà, une pièce qui expire est signalée. */
export const seuilExpirationJours = (): number => parametre("expirationPieceJours");

export type EtatPiece = "valide" | "expire_bientot" | "expiree" | "remplacee" | "sans_echeance";

export interface PieceDatee {
  id: string;
  nature: NaturePiece;
  /** Date ISO `AAAA-MM-JJ`. */
  delivreeLe: string | null;
  expireLe: string | null;
  /** Horodatage d'enregistrement, pour départager deux pièces sans date. */
  creeLe: Date;
}

function jours(de: string, a: string): number {
  return Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);
}

/**
 * État de chaque pièce du dossier d'un collaborateur.
 *
 * Pour une nature remplaçable, seule la plus récente compte : la CNI expirée
 * l'an dernier, remplacée depuis, ne doit plus déclencher d'alerte. « Plus
 * récente » se lit d'abord à la délivrance, puis à l'enregistrement.
 */
export function etatsPieces(pieces: readonly PieceDatee[], aujourdhui: string): Map<string, { etat: EtatPiece; jours: number | null }> {
  const courantes = new Map<NaturePiece, PieceDatee>();
  for (const p of pieces) {
    if (!PIECES[p.nature].remplacable) continue;
    const actuelle = courantes.get(p.nature);
    if (!actuelle || plusRecente(p, actuelle)) courantes.set(p.nature, p);
  }

  const etats = new Map<string, { etat: EtatPiece; jours: number | null }>();
  for (const p of pieces) {
    const courante = courantes.get(p.nature);
    if (PIECES[p.nature].remplacable && courante && courante.id !== p.id) {
      etats.set(p.id, { etat: "remplacee", jours: null });
      continue;
    }
    if (!p.expireLe) {
      etats.set(p.id, { etat: "sans_echeance", jours: null });
      continue;
    }
    const restant = jours(aujourdhui, p.expireLe);
    etats.set(p.id, {
      etat: restant < 0 ? "expiree" : restant <= seuilExpirationJours() ? "expire_bientot" : "valide",
      jours: restant,
    });
  }
  return etats;
}

function plusRecente(a: PieceDatee, b: PieceDatee): boolean {
  const da = a.delivreeLe ?? "";
  const db = b.delivreeLe ?? "";
  if (da !== db) return da > db;
  return a.creeLe.getTime() > b.creeLe.getTime();
}

/** Ce qui vaut pièce d'identité au dossier : choisi à l'embauche, présenté au contrôle. */
export const PIECES_IDENTITE = ["cni", "passeport", "carte_consulaire", "permis"] as const satisfies readonly NaturePiece[];
export type PieceIdentite = (typeof PIECES_IDENTITE)[number];

/** Catégories du permis de conduire ivoirien. */
export const CATEGORIES_PERMIS = ["A", "B", "C", "D", "E"] as const;

/** Les catégories cochées, dans l'ordre du permis : « B, C ». Rien de coché : `null`. */
export function categoriesPermis(cochees: readonly string[]): string | null {
  const retenues = CATEGORIES_PERMIS.filter((c) => cochees.includes(c));
  return retenues.length ? retenues.join(", ") : null;
}

/**
 * Ce qu'un dossier de collaborateur doit au minimum contenir.
 *
 * Une pièce d'identité — CNI ou passeport, l'un ou l'autre —, la CMU, le RIB
 * pour verser le salaire, le CV et la photo. Le reste dépend du poste : un
 * permis pour un chauffeur, un certificat médical en restauration.
 */
export function piecesManquantes(natures: ReadonlySet<NaturePiece>, aPhoto: boolean): string[] {
  const manque: string[] = [];
  if (!PIECES_IDENTITE.some((n) => natures.has(n))) manque.push("pièce d'identité (CNI, passeport, carte consulaire ou permis)");
  if (!natures.has("cmu")) manque.push("carte CMU");
  if (!natures.has("rib")) manque.push("RIB");
  if (!natures.has("cv")) manque.push("CV");
  if (!aPhoto) manque.push("photo");
  return manque;
}

/** Formats acceptés pour une pièce : scan ou photo, et les documents usuels d'un CV. */
export const TYPES_PIECE: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};

/** 15 Mo par fichier, comme partout (`src/lib/taille-fichiers.ts`). */
export const TAILLE_MAX_PIECE = TAILLE_MAX_FICHIER;

/**
 * Photo d'identité réduite dans le navigateur, gardée en base pour le badge
 * hors ligne. Mesurée en caractères de data URL : c'est ce que borne la
 * contrainte `employees_photo`.
 */
export const TAILLE_MAX_PHOTO_DATA_URL = 131_072;

/** Photo recevable : image en data URL, sous la borne de la base. */
export function photoValide(photo: string): boolean {
  return photo.length <= TAILLE_MAX_PHOTO_DATA_URL && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo);
}

// ------------------------------------------------- documents administratifs

/**
 * Documents administratifs que tout collaborateur doit fournir, souvent
 * après l'embauche : on suit, pour chacun, s'il est fourni, sa date
 * d'émission et sa date de péremption. Un document périmé se redemande.
 */
export const DOCUMENTS_ADMINISTRATIFS = ["casier_judiciaire", "certificat_residence", "extrait_naissance", "cmu"] as const satisfies readonly NaturePiece[];
export type DocumentAdministratif = (typeof DOCUMENTS_ADMINISTRATIFS)[number];

export type EtatDocument = "a_fournir" | "fourni" | "sans_peremption" | "a_renouveler" | "perime";

export const LIBELLES_ETAT_DOCUMENT: Record<EtatDocument, string> = {
  a_fournir: "À fournir",
  fourni: "Fourni",
  sans_peremption: "Fourni, péremption non saisie",
  a_renouveler: "À renouveler",
  perime: "Périmé",
};

export interface SuiviDocument {
  nature: DocumentAdministratif;
  etat: EtatDocument;
  /** Pièce retenue : la plus récente de la nature. */
  pieceId: string | null;
  emisLe: string | null;
  perimeLe: string | null;
  /** Jours avant péremption ; négatif, périmé depuis. */
  jours: number | null;
}

/**
 * Où en est un collaborateur de ses documents administratifs. Pour chaque
 * document, la pièce la plus récente compte ; sans pièce, il est à fournir.
 * À 30 jours de sa péremption, il est à renouveler.
 */
export function suiviDocuments(pieces: readonly PieceDatee[], aujourdhui: string): SuiviDocument[] {
  return DOCUMENTS_ADMINISTRATIFS.map((nature) => {
    const candidates = pieces.filter((p) => p.nature === nature);
    if (candidates.length === 0) return { nature, etat: "a_fournir", pieceId: null, emisLe: null, perimeLe: null, jours: null };
    const retenue = candidates.reduce((a, b) => (plusRecente(b, a) ? b : a));
    if (!retenue.expireLe) return { nature, etat: "sans_peremption", pieceId: retenue.id, emisLe: retenue.delivreeLe, perimeLe: null, jours: null };
    const restant = jours(aujourdhui, retenue.expireLe);
    const etat: EtatDocument = restant < 0 ? "perime" : restant <= seuilExpirationJours() ? "a_renouveler" : "fourni";
    return { nature, etat, pieceId: retenue.id, emisLe: retenue.delivreeLe, perimeLe: retenue.expireLe, jours: restant };
  });
}

/** Un document qui demande une action : à fournir, à renouveler ou périmé. */
export function documentEnAttente(etat: EtatDocument): boolean {
  return etat === "a_fournir" || etat === "a_renouveler" || etat === "perime";
}
