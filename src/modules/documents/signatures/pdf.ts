import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import fontkit from "@pdf-lib/fontkit";
import {
  concatTransformationMatrix,
  LineCapStyle,
  PDFDocument,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  StandardFonts,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";

import { appareilLisible, boiteTrace, EVENEMENTS, PAGES_MAX, rectangleZone, repereAffiche, type ModeTrace, type TypeEvenement, type Zone } from "./regles";

/**
 * Le PDF des signatures : copie figée au départ, PDF signé à l'arrivée.
 *
 * Tout se fait dans le processus (`pdf-lib`), sans service extérieur : un
 * contrat ne quitte pas le serveur pour être tamponné.
 */

const ENCRE = rgb(0.06, 0.13, 0.21);
const GRIS = rgb(0.4, 0.45, 0.5);
const FILET = rgb(0.82, 0.85, 0.88);
const OR = rgb(0.72, 0.55, 0.2);

/** Le document à signer, en PDF. Une photo ou un scan (JPEG, PNG) devient une page A4. */
export async function figerPdf(contenu: Uint8Array, typeMime: string): Promise<{ pdf: Uint8Array; pages: number }> {
  let doc: PDFDocument;
  if (typeMime === "application/pdf") {
    try {
      doc = await PDFDocument.load(contenu, { updateMetadata: false });
    } catch (erreur) {
      if (erreur instanceof Error && /encrypted/i.test(erreur.message)) {
        throw new Error("Ce PDF est protégé : enregistrez-en une copie sans protection, puis joignez-la.");
      }
      throw new Error("Ce PDF est illisible : enregistrez-le de nouveau, puis joignez-le.");
    }
    const pages = doc.getPageCount();
    if (pages === 0) throw new Error("Ce PDF ne contient aucune page.");
    if (pages > PAGES_MAX) throw new Error(`Ce PDF compte ${pages} pages, pour ${PAGES_MAX} au plus.`);
    // Les octets reçus, intacts : l'empreinte du certificat est celle du fichier que chacun détient.
    return { pdf: contenu, pages };
  }
  if (typeMime === "image/jpeg" || typeMime === "image/png") {
    doc = await PDFDocument.create();
    let image: PDFImage;
    try {
      image = typeMime === "image/png" ? await doc.embedPng(contenu) : await doc.embedJpg(contenu);
    } catch {
      throw new Error("Cette image est illisible.");
    }
    const [l, h] = image.width > image.height ? [841.89, 595.28] : [595.28, 841.89];
    const page = doc.addPage([l, h]);
    const t = image.scaleToFit(l - 40, h - 40);
    page.drawImage(image, { x: (l - t.width) / 2, y: (h - t.height) / 2, width: t.width, height: t.height });
    return { pdf: await doc.save(), pages: 1 };
  }
  throw new Error("Seuls un PDF ou une image (JPEG, PNG) se signent. Depuis Word ou Excel : « Enregistrer sous », PDF.");
}

export interface SignatairePdf {
  id: string;
  nom: string;
  fonction: string | null;
  interne: boolean;
  email: string | null;
  telephone: string | null;
  signeLe: Date;
  mode: ModeTrace;
  signature: string;
  paraphe: string | null;
  reponses: Record<string, string>;
  adresseIp: string | null;
  appareil: string | null;
  parCode: boolean;
}

export interface DossierPdf {
  reference: string;
  document: string;
  entreprise: string;
  demandeur: string;
  envoyeeLe: Date | null;
  acheveeLe: Date;
  empreinteOriginal: string;
  pages: number;
  signataires: SignatairePdf[];
  zones: Zone[];
  evenements: { le: Date; type: string; acteur: string; detail: string | null; adresseIp: string | null }[];
}

/** Côte d'Ivoire : heure universelle, toute l'année. */
const JOUR = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeZone: "Africa/Abidjan" });
const MOMENT = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Africa/Abidjan" });

interface Polices {
  texte: PDFFont;
  gras: PDFFont;
  manuscrite: PDFFont;
}

/** Une police ne connaît pas toutes les lettres : l'accent rare tombe, le reste du nom demeure. */
function ecrivable(texte: string, police: PDFFont): string {
  const connus = new Set(police.getCharacterSet());
  return [...texte.replace(/[\u202f\u00a0\s]/g, " ")]
    .map((c) => {
      if (connus.has(c.codePointAt(0)!)) return c;
      const base = c.normalize("NFD")[0];
      return connus.has(base.codePointAt(0)!) ? base : "?";
    })
    .join("");
}

function tailleQuiTient(texte: string, police: PDFFont, largeur: number, hauteur: number, max = 60): number {
  const pourUn = police.widthOfTextAtSize(texte, 1) || 1;
  return Math.min(max, largeur / pourUn, hauteur / police.heightAtSize(1));
}

function tracer(page: PDFPage, trace: string, r: { x: number; y: number; largeur: number; hauteur: number }) {
  const b = boiteTrace(trace);
  const echelle = Math.min(r.largeur / b.largeur, r.hauteur / b.hauteur);
  const x = r.x + (r.largeur - b.largeur * echelle) / 2 - b.x * echelle;
  const y = r.y + (r.hauteur + b.hauteur * echelle) / 2 + b.y * echelle;
  page.drawSvgPath(trace, { x, y, scale: echelle, borderColor: ENCRE, borderWidth: Math.min(1.4, Math.max(0.6, r.hauteur / 22)) / echelle, borderLineCap: LineCapStyle.Round });
}

function ecrireDans(page: PDFPage, brut: string, police: PDFFont, r: { x: number; y: number; largeur: number; hauteur: number }, max: number, centre = false) {
  const texte = ecrivable(brut, police);
  const taille = tailleQuiTient(texte, police, r.largeur, r.hauteur, max);
  const l = police.widthOfTextAtSize(texte, taille);
  const h = police.heightAtSize(taille, { descender: false });
  page.drawText(texte, { x: centre ? r.x + (r.largeur - l) / 2 : r.x, y: r.y + (r.hauteur - h) / 2 + h * 0.08, size: taille, font: police, color: ENCRE });
}

function marquer(page: PDFPage, s: SignatairePdf, valeur: string, r: { x: number; y: number; largeur: number; hauteur: number }, p: Polices) {
  if (s.mode === "dessinee") tracer(page, valeur, r);
  else ecrireDans(page, valeur, p.manuscrite, r, 48, true);
}

function poserZone(page: PDFPage, z: Zone, s: SignatairePdf, reference: string, p: Polices) {
  const media = page.getMediaBox();
  const rogne = page.getCropBox();
  // La page affichée : la partie rognée, jamais plus grande que la page elle-même.
  const x = Math.max(media.x, rogne.x);
  const y = Math.max(media.y, rogne.y);
  const cadre = {
    x,
    y,
    largeur: Math.min(media.x + media.width, rogne.x + rogne.width) - x,
    hauteur: Math.min(media.y + media.height, rogne.y + rogne.height) - y,
    rotation: page.getRotation().angle,
  };
  const { matrice, ...affiche } = repereAffiche(cadre);
  const r = rectangleZone(z, affiche);

  page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...matrice));
  if (z.type === "signature") {
    // Au pied de la signature : qui, quand, sous quelle référence. Omis si la zone est trop basse.
    const pied = r.hauteur >= 28 ? 7 : 0;
    marquer(page, s, s.signature, { ...r, y: r.y + pied, hauteur: r.hauteur - pied }, p);
    if (pied) ecrireDans(page, `Signé électroniquement par ${s.nom} le ${MOMENT.format(s.signeLe)} · ${reference}`, p.texte, { ...r, hauteur: pied - 1 }, 5.5, true);
  } else if (z.type === "paraphe") {
    if (s.paraphe) marquer(page, s, s.paraphe, r, p);
  } else {
    const texte = z.type === "date" ? JOUR.format(s.signeLe) : z.type === "nom" ? [s.nom, s.fonction].filter(Boolean).join(", ") : s.reponses[z.id] ?? "";
    if (texte) ecrireDans(page, texte, p.texte, r, 11);
  }
  page.pushOperators(popGraphicsState());
}

// ---------------------------------------------------------------- certificat

const A4 = { largeur: 595.28, hauteur: 841.89 };
const MARGE = 48;

/** Feuille qui se remplit de haut en bas et passe d'elle-même à la suivante. */
class Feuille {
  page!: PDFPage;
  y = 0;
  constructor(
    private doc: PDFDocument,
    private p: Polices,
    private pied: string,
  ) {
    this.nouvelle();
  }
  nouvelle() {
    this.page = this.doc.addPage([A4.largeur, A4.hauteur]);
    this.page.drawRectangle({ x: 0, y: A4.hauteur - 8, width: A4.largeur, height: 8, color: ENCRE });
    this.page.drawText(ecrivable(this.pied, this.p.texte), { x: MARGE, y: 26, size: 7.5, font: this.p.texte, color: GRIS });
    this.y = A4.hauteur - 50;
  }
  place(hauteur: number) {
    if (this.y - hauteur < 48) this.nouvelle();
  }
  lignes(brut: string, police: PDFFont, taille: number, largeur: number): string[] {
    const sorties: string[] = [];
    let courante = "";
    const pousser = (mot: string) => {
      // Une empreinte ou une adresse sans espace se coupe à la largeur.
      let reste = mot;
      while (police.widthOfTextAtSize(reste, taille) > largeur) {
        let n = reste.length - 1;
        while (n > 1 && police.widthOfTextAtSize(reste.slice(0, n), taille) > largeur) n--;
        sorties.push(reste.slice(0, n));
        reste = reste.slice(n);
      }
      courante = reste;
    };
    for (const mot of ecrivable(brut, police).split(" ")) {
      const essai = courante ? `${courante} ${mot}` : mot;
      if (police.widthOfTextAtSize(essai, taille) <= largeur) courante = essai;
      else {
        if (courante) sorties.push(courante);
        pousser(mot);
      }
    }
    if (courante) sorties.push(courante);
    return sorties;
  }
  texte(brut: string, { taille = 9, gras = false, largeur = A4.largeur - 2 * MARGE, couleur = ENCRE } = {}) {
    const interligne = 1.4;
    const police = gras ? this.p.gras : this.p.texte;
    for (const ligne of this.lignes(brut, police, taille, largeur)) {
      this.place(taille * interligne);
      this.y -= taille * interligne;
      this.page.drawText(ligne, { x: MARGE, y: this.y, size: taille, font: police, color: couleur });
    }
  }
  titre(texte: string) {
    this.place(46);
    this.y -= 14;
    this.texte(texte, { taille: 11, gras: true });
    this.y -= 5;
    this.page.drawLine({ start: { x: MARGE, y: this.y }, end: { x: A4.largeur - MARGE, y: this.y }, thickness: 0.8, color: OR });
    this.y -= 4;
  }
  /** Libellé à gauche, valeur à droite, sur autant de lignes qu'il faut. */
  champ(libelle: string, valeur: string, x = MARGE, colonne = 120, largeurTotale = A4.largeur - MARGE - x) {
    const lignes = this.lignes(valeur, this.p.texte, 9, largeurTotale - colonne);
    this.place(lignes.length * 12.6);
    this.page.drawText(ecrivable(libelle, this.p.texte), { x, y: this.y - 12.6, size: 9, font: this.p.texte, color: GRIS });
    for (const ligne of lignes) {
      this.y -= 12.6;
      this.page.drawText(ligne, { x: x + colonne, y: this.y, size: 9, font: this.p.texte, color: ENCRE });
    }
  }
}

function certificat(doc: PDFDocument, d: DossierPdf, p: Polices) {
  const f = new Feuille(doc, p, `${d.entreprise} · Certificat de signature ${d.reference} · Heures d'Abidjan (UTC)`);
  f.texte("Certificat de signature", { taille: 20, gras: true });
  f.y -= 5;
  f.texte(`${d.entreprise} · Maria Suite`, { taille: 9, couleur: GRIS });

  f.titre("Document");
  f.champ("Référence", d.reference);
  f.champ("Document", d.document);
  f.champ("Pages", `${d.pages}, plus ce certificat`);
  f.champ("Demandé par", d.demandeur);
  if (d.envoyeeLe) f.champ("Envoyé le", MOMENT.format(d.envoyeeLe));
  f.champ("Achevé le", MOMENT.format(d.acheveeLe));
  f.texte("Empreinte SHA-256 du document soumis à signature", { couleur: GRIS });
  f.texte(d.empreinteOriginal, { taille: 9 });

  f.titre(d.signataires.length > 1 ? `Signataires (${d.signataires.length})` : "Signataire");
  for (const s of d.signataires) {
    f.place(100);
    f.y -= 6;
    const haut = f.y;
    const page = f.page;
    f.texte(s.nom, { taille: 10.5, gras: true, largeur: 300 });
    if (s.fonction) f.texte(s.fonction, { couleur: GRIS, largeur: 300 });
    const bloc = (libelle: string, valeur: string) => f.champ(libelle, valeur, MARGE, 90, 310);
    bloc("Signé le", MOMENT.format(s.signeLe));
    bloc("Identifié par", s.interne ? "son compte Maria Suite" : `un lien personnel${s.parCode ? " et un code de sécurité" : ""}`);
    const contact = [s.email, s.telephone].filter(Boolean).join(" · ");
    if (contact) bloc("Coordonnées", contact);
    bloc("Signature", s.mode === "dessinee" ? "dessinée à l'écran" : "nom tapé au clavier");
    bloc("Adresse IP", s.adresseIp ?? "inconnue");
    bloc("Appareil", appareilLisible(s.appareil));
    const cadre = { x: A4.largeur - MARGE - 170, y: haut - 72, largeur: 170, hauteur: 66 };
    page.drawRectangle({ x: cadre.x, y: cadre.y, width: cadre.largeur, height: cadre.hauteur, borderColor: FILET, borderWidth: 0.8 });
    marquer(page, s, s.signature, { x: cadre.x + 10, y: cadre.y + 8, largeur: cadre.largeur - 20, hauteur: cadre.hauteur - 16 }, p);
    if (f.page === page) f.y = Math.min(f.y, cadre.y);
    f.y -= 6;
    f.page.drawLine({ start: { x: MARGE, y: f.y }, end: { x: A4.largeur - MARGE, y: f.y }, thickness: 0.5, color: FILET });
  }

  f.titre("Piste d'audit");
  for (const e of d.evenements) {
    const quoi = [EVENEMENTS[e.type as TypeEvenement] ?? e.type, e.acteur, e.detail, e.adresseIp && `IP ${e.adresseIp}`].filter(Boolean).join(" · ");
    f.champ(MOMENT.format(e.le), quoi, MARGE, 105);
  }

  f.titre("Portée");
  f.texte(
    "Signature électronique simple. Ce certificat relève les preuves réunies par l'application : identité déclarée, moyen d'accès, date, adresse et appareil de chaque signataire. " +
      "Il n'est pas délivré par un prestataire de services de confiance et ne vaut pas signature électronique qualifiée.",
    { taille: 8, couleur: GRIS },
  );
}

/** Le PDF signé : chaque zone remplie à sa place, puis le certificat de preuve. */
export async function composerPdfSigne(original: Uint8Array, d: DossierPdf): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original, { updateMetadata: false });
  doc.registerFontkit(fontkit);
  const police = await readFile(join(/* turbopackIgnore: true */ process.cwd(), "public/polices/caveat-signature.ttf"));
  const p: Polices = {
    texte: await doc.embedFont(StandardFonts.Helvetica),
    gras: await doc.embedFont(StandardFonts.HelveticaBold),
    manuscrite: await doc.embedFont(police, { subset: true }),
  };
  const pages = doc.getPages();
  const parId = new Map(d.signataires.map((s) => [s.id, s]));
  for (const z of d.zones) {
    const page = pages[z.page - 1];
    const s = parId.get(z.signataireId);
    if (page && s) poserZone(page, z, s, d.reference, p);
  }
  certificat(doc, d, p);
  return doc.save();
}
