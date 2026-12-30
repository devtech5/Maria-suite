/**
 * Règles de l'archivage, sans base ni React : ce qui se teste. Importable
 * depuis le navigateur — l'empreinte, qui demande `node:crypto`, vit à part.
 *
 * Une archive n'est pas un document de travail. Elle se dépose, elle se
 * relit, elle ne se modifie jamais. Sa valeur tient à deux garanties :
 *
 *   · l'intégrité — l'empreinte SHA-256 prise au dépôt permet de prouver, des
 *     années plus tard, que le fichier relu est bien celui qui a été déposé ;
 *   · la traçabilité — tout dépôt, toute ouverture, tout retrait laisse une
 *     ligne au journal, consultable par l'administrateur légal.
 */

import { refusTailleEnvoi, TAILLE_MAX_FICHIER } from "@/lib/taille-fichiers";
import { parametre } from "@/lib/parametres";

/**
 * Délai pendant lequel l'auteur peut retirer une archive de son espace.
 *
 * Il couvre l'erreur de manipulation : mauvais fichier, doublon. Passé ce
 * délai, l'archive est scellée. Même retirée, elle reste conservée et visible
 * de l'administrateur légal : un retrait masque, il n'efface pas.
 */
export const delaiRetraitHeures = (): number => parametre("retraitArchiveHeures");

/** Espace d'archivage par personne. Au-delà, le dépôt refuse en le disant. */
export const quotaOctets = (): number => parametre("quotaArchives") * 1024 * 1024;

export const FICHIERS_MAX_PAR_ENVOI = 10;

/**
 * Formats acceptés. Liste fermée : accepter tout sauf quelques extensions
 * laisse toujours passer ce qu'on n'a pas prévu — un exécutable renommé.
 */
export const TYPES_ARCHIVABLES: Record<string, Famille> = {
  "application/pdf": "pdf",
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "image/heic": "image",
  "image/gif": "image",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "texte",
  "application/msword": "texte",
  "application/vnd.oasis.opendocument.text": "texte",
  "text/plain": "texte",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "tableur",
  "application/vnd.ms-excel": "tableur",
  "application/vnd.oasis.opendocument.spreadsheet": "tableur",
  "text/csv": "tableur",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "presentation",
  "application/vnd.ms-powerpoint": "presentation",
  "application/json": "donnees",
  "application/xml": "donnees",
  "text/xml": "donnees",
  "application/zip": "compresse",
  "application/x-zip-compressed": "compresse",
  "audio/mpeg": "audio",
  "audio/mp4": "audio",
  "audio/x-m4a": "audio",
  "audio/ogg": "audio",
  "audio/wav": "audio",
  "video/mp4": "video",
  "video/quicktime": "video",
  // Communication : visuels, sources graphiques, vidéos et lots compressés.
  "image/svg+xml": "autre",
  "image/vnd.adobe.photoshop": "autre",
  "application/postscript": "autre",
  "application/illustrator": "autre",
  "image/tiff": "autre",
  "image/bmp": "autre",
  "application/vnd.oasis.opendocument.presentation": "presentation",
  "audio/aac": "audio",
  "audio/x-wav": "audio",
  "audio/mp3": "audio",
  "video/webm": "video",
  "video/x-msvideo": "video",
  "video/x-matroska": "video",
  "application/vnd.rar": "compresse",
  "application/x-rar-compressed": "compresse",
  "application/x-7z-compressed": "compresse",
};

/**
 * Type d'un fichier d'après son extension, pour les formats acceptés.
 *
 * Sert seulement quand le navigateur n'annonce rien (`""`) ou un type
 * générique (`application/octet-stream`) : c'est le cas sous Windows pour un
 * RAR, un PSD, un AI ou une vidéo MKV. Un type annoncé et précis n'est jamais
 * remplacé : « facture.pdf » envoyé comme exécutable reste refusé.
 */
const TYPE_PAR_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  gif: "image/gif",
  svg: "image/svg+xml",
  psd: "image/vnd.adobe.photoshop",
  ai: "application/postscript",
  eps: "application/postscript",
  tif: "image/tiff",
  tiff: "image/tiff",
  bmp: "image/bmp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  odt: "application/vnd.oasis.opendocument.text",
  txt: "text/plain",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  csv: "text/csv",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ppt: "application/vnd.ms-powerpoint",
  odp: "application/vnd.oasis.opendocument.presentation",
  json: "application/json",
  xml: "application/xml",
  zip: "application/zip",
  rar: "application/vnd.rar",
  "7z": "application/x-7z-compressed",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  wav: "audio/wav",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  avi: "video/x-msvideo",
  mkv: "video/x-matroska",
};

/** Le type à retenir pour un fichier reçu : l'annoncé, ou celui de l'extension s'il est muet. */
export function typeEffectif(nomFichier: string, typeAnnonce: string): string {
  const annonce = typeAnnonce.split(";")[0].trim().toLowerCase();
  if (annonce && annonce !== "application/octet-stream") return annonce;
  const point = nomFichier.lastIndexOf(".");
  const extension = point > 0 ? nomFichier.slice(point + 1).toLowerCase() : "";
  return TYPE_PAR_EXTENSION[extension] ?? (annonce || typeAnnonce);
}

export type Famille =
  | "pdf"
  | "image"
  | "texte"
  | "tableur"
  | "presentation"
  | "donnees"
  | "compresse"
  | "audio"
  | "video"
  | "autre";

export const LIBELLE_FAMILLE: Record<Famille, string> = {
  pdf: "PDF",
  image: "Image",
  texte: "Texte",
  tableur: "Tableur",
  presentation: "Présentation",
  donnees: "Données",
  compresse: "Archive compressée",
  audio: "Audio",
  video: "Vidéo",
  autre: "Fichier",
};

/** Le format en clair, tel qu'on le nomme au bureau : « Word », « Image PNG ». */
const FORMATS: Record<string, string> = {
  "application/pdf": "PDF",
  "image/jpeg": "Image JPEG",
  "image/png": "Image PNG",
  "image/webp": "Image WebP",
  "image/heic": "Photo HEIC",
  "image/gif": "Image GIF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "application/msword": "Word 97-2003",
  "application/vnd.oasis.opendocument.text": "Texte OpenDocument",
  "text/plain": "Texte brut",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
  "application/vnd.ms-excel": "Excel 97-2003",
  "application/vnd.oasis.opendocument.spreadsheet": "Classeur OpenDocument",
  "text/csv": "CSV",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PowerPoint",
  "application/vnd.ms-powerpoint": "PowerPoint 97-2003",
  "application/json": "JSON",
  "application/xml": "XML",
  "text/xml": "XML",
  "application/zip": "ZIP",
  "application/x-zip-compressed": "ZIP",
  "audio/mpeg": "Audio MP3",
  "audio/mp4": "Audio M4A",
  "audio/x-m4a": "Audio M4A",
  "audio/ogg": "Audio OGG",
  "audio/wav": "Audio WAV",
  "video/mp4": "Vidéo MP4",
  "video/quicktime": "Vidéo MOV",
  "image/svg+xml": "Image SVG",
  "image/vnd.adobe.photoshop": "Photoshop PSD",
  "application/postscript": "Illustrator / EPS",
  "application/illustrator": "Illustrator",
  "image/tiff": "Image TIFF",
  "image/bmp": "Image BMP",
  "application/vnd.oasis.opendocument.presentation": "Présentation OpenDocument",
  "audio/aac": "Audio AAC",
  "audio/x-wav": "Audio WAV",
  "audio/mp3": "Audio MP3",
  "video/webm": "Vidéo WebM",
  "video/x-msvideo": "Vidéo AVI",
  "video/x-matroska": "Vidéo MKV",
  "application/vnd.rar": "Archive RAR",
  "application/x-rar-compressed": "Archive RAR",
  "application/x-7z-compressed": "Archive 7z",
};

export function libelleFormat(typeMime: string): string {
  return FORMATS[typeMime] ?? LIBELLE_FAMILLE[familleDe(typeMime)];
}

/** Extension affichée sur l'icône : celle du nom, sinon celle du format. */
export function extensionDe(nomFichier: string): string {
  const point = nomFichier.lastIndexOf(".");
  if (point <= 0 || point === nomFichier.length - 1) return "";
  return nomFichier.slice(point + 1, point + 6).toUpperCase();
}

/** Extensions proposées au sélecteur de fichiers, dans l'ordre du navigateur. */
export const ACCEPT_ARCHIVES = [
  ".pdf",
  "image/*",
  ".doc,.docx,.odt,.txt",
  ".xls,.xlsx,.ods,.csv",
  ".ppt,.pptx,.odp",
  ".svg,.psd,.ai,.eps,.tif,.tiff,.bmp",
  ".json,.xml,.zip,.rar,.7z",
  "audio/*",
  "video/*",
  ".mp4,.mov,.webm,.avi,.mkv",
].join(",");

export function familleDe(typeMime: string): Famille {
  return TYPES_ARCHIVABLES[typeMime] ?? "autre";
}

export function typeArchivable(typeMime: string): boolean {
  return typeMime in TYPES_ARCHIVABLES;
}

/** Le retrait est-il encore ouvert à l'auteur ? */
export function retraitPossible(deposeLe: Date, maintenant: Date = new Date()): boolean {
  return maintenant.getTime() - deposeLe.getTime() < delaiRetraitHeures() * 3600 * 1000;
}

/** Heures restantes avant scellement, arrondies au-dessus ; 0 une fois scellée. */
export function heuresAvantScellement(deposeLe: Date, maintenant: Date = new Date()): number {
  const restant = delaiRetraitHeures() * 3600 * 1000 - (maintenant.getTime() - deposeLe.getTime());
  return restant > 0 ? Math.ceil(restant / 3600 / 1000) : 0;
}

/**
 * Contrôle d'un envoi, AVANT le premier dépôt : un lot refusé à mi-chemin
 * laisserait des archives partielles.
 *
 * Rend le motif du refus, ou `null` si l'envoi passe.
 */
export function refusEnvoi(
  fichiers: readonly { nom: string; typeMime: string; taille: number }[],
  dejaUtilise: number,
  /** 15 Mo par fichier ; 50 Mo pour un dépôt dans un dossier partagé. */
  maxFichier: number = TAILLE_MAX_FICHIER,
): string | null {
  if (fichiers.length === 0) return "Choisissez au moins un fichier.";
  if (fichiers.length > FICHIERS_MAX_PAR_ENVOI) return `${FICHIERS_MAX_PAR_ENVOI} fichiers au plus par envoi.`;

  // Plafond par fichier, et l'envoi sous le plafond des requêtes (`src/lib/taille-fichiers.ts`).
  const tropLourd = refusTailleEnvoi(fichiers, maxFichier);
  if (tropLourd) return tropLourd;
  const total = fichiers.reduce((s, f) => s + f.taille, 0);
  if (dejaUtilise + total > quotaOctets()) {
    return `Espace insuffisant : il reste ${tailleLisible(Math.max(0, quotaOctets() - dejaUtilise))} sur ${tailleLisible(quotaOctets())}.`;
  }
  for (const f of fichiers) {
    if (f.taille <= 0) return `« ${f.nom} » est vide.`;
    if (!typeArchivable(f.typeMime)) {
      return `« ${f.nom} » : format non accepté (${f.typeMime || "inconnu"}).`;
    }
  }
  return null;
}

/** Taille lisible : Ko en dessous du mégaoctet, Mo avec une décimale au-dessus. */
export function tailleLisible(octets: number): string {
  const decimal = (n: number) => n.toFixed(1).replace(/\.0$/, "").replace(".", ",");
  if (octets >= 1024 * 1024 * 1024) return `${decimal(octets / 1024 / 1024 / 1024)} Go`;
  if (octets >= 1024 * 1024) return `${decimal(octets / 1024 / 1024)} Mo`;
  return `${Math.max(1, Math.round(octets / 1024))} Ko`;
}

/** Part du quota consommée, en pour cent entier, plafonnée à 100. */
export function partQuota(utilise: number): number {
  return Math.min(100, Math.round((utilise * 100) / quotaOctets()));
}

// ------------------------------------------------------------ dossiers partagés

export interface RegleDossier {
  visibilite: "tous" | "selection";
  /** Tous ceux qui voient le dossier peuvent y déposer. */
  depotOuvert: boolean;
  /** Membres désignés, pour la visibilité « sélection » ; avec « tous », ceux qui ont un droit particulier. */
  designes: readonly string[];
  /** Membres à qui le dépôt est accordé un par un, le dossier fût-il visible de tous. */
  deposants?: readonly string[];
}

/**
 * Le dossier est-il visible de cette personne ?
 *
 * Celui qui gère les dossiers les voit tous : il ne peut pas administrer ce
 * qu'il ne voit pas. Pour les autres, « tous » ouvre à chacun, « sélection »
 * aux seuls désignés — personne de désigné, le dossier est masqué.
 */
export function dossierVisible(regle: RegleDossier, userId: string, gestionnaire: boolean): boolean {
  if (gestionnaire) return true;
  return regle.visibilite === "tous" || regle.designes.includes(userId);
}

/**
 * Peut-elle y déposer ? Le gestionnaire toujours ; un membre à qui le dépôt est
 * accordé nommément ; sinon, tout membre qui voit le dossier si le dépôt y est
 * ouvert à tous. Voir ne suffit jamais : on accorde de voir à beaucoup, de
 * déposer à quelques-uns.
 */
export function depotDossierPermis(regle: RegleDossier, userId: string, gestionnaire: boolean): boolean {
  if (gestionnaire) return true;
  if (regle.deposants?.includes(userId)) return true;
  return regle.depotOuvert && dossierVisible(regle, userId, false);
}

/** Qui dépose, en une phrase, tel que l'écran le dit. */
export function resumeDepot(regle: Pick<RegleDossier, "depotOuvert" | "deposants">): string {
  if (regle.depotOuvert) return "Les membres qui le voient peuvent y déposer";
  const n = regle.deposants?.length ?? 0;
  if (n > 0) return `Dépôt accordé à ${n} membre${n > 1 ? "s" : ""} — lecture seule pour les autres`;
  return "Lecture seule pour les membres";
}

/** La même chose en deux ou trois mots, pour une vignette. */
export function resumeDepotCourt(regle: Pick<RegleDossier, "depotOuvert" | "deposants">): string {
  if (regle.depotOuvert) return "Dépôt ouvert";
  const n = regle.deposants?.length ?? 0;
  return n > 0 ? `Dépôt : ${n} membre${n > 1 ? "s" : ""}` : "Lecture seule";
}

/** Résumé de la visibilité, tel que l'écran l'affiche. */
export function resumeVisibilite(regle: Pick<RegleDossier, "visibilite" | "designes">): string {
  if (regle.visibilite === "tous") return "Visible de tous les membres";
  const n = regle.designes.length;
  if (n === 0) return "Masqué — visible des seuls administrateurs";
  return `Visible de ${n} membre${n > 1 ? "s" : ""}`;
}

/** La même règle en deux mots, pour une vignette de dossier. */
export function resumeVisibiliteCourt(regle: Pick<RegleDossier, "visibilite" | "designes">): string {
  if (regle.visibilite === "tous") return "Tous";
  const n = regle.designes.length;
  return n === 0 ? "Masqué" : `${n} membre${n > 1 ? "s" : ""}`;
}

// ------------------------------------------------------------ sous-dossiers

/** Profondeur maximale : COMPTABILITÉ › Bons de caisse › 2026 › Janvier. */
export const PROFONDEUR_MAX_DOSSIERS = 4;

/** Un dossier dans l'arbre, avec sa propre règle. */
export interface NoeudDossier extends RegleDossier {
  id: string;
  parentId: string | null;
  /** Vu exactement par ceux qui voient son parent. */
  visibiliteHeritee: boolean;
}

/**
 * Le dossier est-il ouvert à cette personne ?
 *
 * Il faut voir chaque dossier de la branche, du premier niveau jusqu'à lui :
 * un sous-dossier ne s'ouvre jamais à qui ne voit pas son parent. Un
 * sous-dossier « comme le parent » n'ajoute aucune condition. Celui qui gère
 * les dossiers voit tout. Une branche cassée (parent introuvable) ou une
 * boucle ferment le dossier.
 */
export function dossierAccessible(
  arbre: ReadonlyMap<string, NoeudDossier>,
  dossierId: string,
  userId: string,
  gestionnaire: boolean,
): boolean {
  const vus = new Set<string>();
  let courant = arbre.get(dossierId);
  while (courant) {
    if (vus.has(courant.id)) return false;
    vus.add(courant.id);
    if (!gestionnaire && !courant.visibiliteHeritee && !dossierVisible(courant, userId, false)) return false;
    if (!courant.parentId) return true;
    courant = arbre.get(courant.parentId);
  }
  return false;
}

/** Peut-on déposer dans ce dossier : le voir, branche comprise, et y avoir le dépôt. */
export function depotAccessible(
  arbre: ReadonlyMap<string, NoeudDossier>,
  dossierId: string,
  userId: string,
  gestionnaire: boolean,
): boolean {
  const noeud = arbre.get(dossierId);
  if (!noeud || !dossierAccessible(arbre, dossierId, userId, gestionnaire)) return false;
  if (gestionnaire) return true;
  return Boolean(noeud.deposants?.includes(userId)) || noeud.depotOuvert;
}

/** Les ancêtres d'un dossier, du premier niveau à son parent direct. */
export function ancetres<T extends { id: string; parentId: string | null }>(arbre: ReadonlyMap<string, T>, dossierId: string): T[] {
  const chaine: T[] = [];
  const vus = new Set<string>([dossierId]);
  let parentId = arbre.get(dossierId)?.parentId ?? null;
  while (parentId && !vus.has(parentId)) {
    const parent = arbre.get(parentId);
    if (!parent) break;
    chaine.unshift(parent);
    vus.add(parentId);
    parentId = parent.parentId;
  }
  return chaine;
}

/** Niveau d'un dossier : 1 au premier niveau. */
export function profondeur<T extends { id: string; parentId: string | null }>(arbre: ReadonlyMap<string, T>, dossierId: string): number {
  return ancetres(arbre, dossierId).length + 1;
}

export const LIBELLE_CONTENU: Record<"libre" | "bons_caisse" | "preuves_bons_caisse", { titre: string; aide: string }> = {
  libre: { titre: "Fichiers déposés", aide: "Les membres y déposent leurs fichiers, comme dans tout dossier." },
  bons_caisse: {
    titre: "Bons de caisse (automatique)",
    aide: "Réunit tout seul les bons de caisse faits dans l'application. On n'y dépose rien.",
  },
  preuves_bons_caisse: {
    titre: "Factures et reçus des bons de caisse",
    aide: "Le collaborateur y dépose la facture ou le reçu de chaque bon décaissé ; les bons sans preuve y sont signalés.",
  },
};

/** Les contenus qu'un nouveau dossier peut prendre : un seul dossier automatique de chaque sorte. */
export function contenusLibres(
  existants: readonly { contenu: "libre" | "bons_caisse" | "preuves_bons_caisse" }[],
): ("libre" | "bons_caisse" | "preuves_bons_caisse")[] {
  return (["libre", "bons_caisse", "preuves_bons_caisse"] as const).filter((c) => c === "libre" || !existants.some((d) => d.contenu === c));
}
