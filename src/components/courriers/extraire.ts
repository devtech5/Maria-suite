import type { Worker as LecteurOptique } from "tesseract.js";

import { lireTexte } from "@/lib/texte-fichier";
import { reconstituer, type LigneLue } from "@/modules/courriers/lecture";
import { typeImporte } from "@/modules/courriers/regles";

/**
 * Le texte d'un courrier importé, lu DANS le navigateur : Word et texte tels
 * quels, PDF par son texte, photo et PDF scanné par lecture optique
 * (Tesseract, servi par notre origine depuis `public/ocr`). Aucun service
 * tiers ne voit le courrier, et le serveur ne fait pas ce travail lourd.
 */

/** Au-delà, la lecture optique d'un téléphone prendrait des minutes. */
export const PAGES_OPTIQUES_MAX = 10;
const PAGES_MAX = 30;
/** Sous ce nombre de caractères, une page de PDF est une image scannée. */
const TEXTE_MIN = 40;
/** Une page A4 à environ 200 points par pouce : assez pour lire, pas trop pour la mémoire. */
const COTE_OPTIQUE = 2300;

export type Avancer = (etape: string, fraction: number) => void;
export interface TexteExtrait {
  texte: string;
  /** Lu sur une image : des lettres peuvent être fausses. */
  optique: boolean;
  avertissement: string | null;
}

/** Module minimal qui n'existe que si le navigateur connaît les instructions SIMD. */
const SONDE_SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

async function ouvrirLecteur(surProgres: (p: number) => void): Promise<LecteurOptique> {
  const { createWorker, OEM } = await import("tesseract.js");
  const simd = WebAssembly.validate(SONDE_SIMD);
  return createWorker("fra", OEM.LSTM_ONLY, {
    workerPath: "/ocr/worker.min.js",
    corePath: `/ocr/tesseract-core-${simd ? "simd-" : ""}lstm.wasm.js`,
    langPath: "/ocr",
    logger: (m) => m.status === "recognizing text" && surProgres(m.progress),
  });
}

async function lirePage(lecteur: LecteurOptique, image: HTMLCanvasElement, page: number): Promise<LigneLue[]> {
  const { data } = await lecteur.recognize(image, { rotateAuto: true }, { blocks: true, text: false });
  return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.map((l) => ({ texte: l.text, page, ...l.bbox }))));
}

/** La photo, redressée selon son sens de prise de vue et ramenée à une taille lisible. */
async function toileDe(fichier: File): Promise<HTMLCanvasElement> {
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(fichier, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Cette image ne s'ouvre pas. Reprenez la photo, ou enregistrez-la en JPEG.");
  }
  const echelle = Math.min(1, COTE_OPTIQUE / Math.max(image.width, image.height));
  const toile = document.createElement("canvas");
  toile.width = Math.round(image.width * echelle);
  toile.height = Math.round(image.height * echelle);
  const c = toile.getContext("2d")!;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, toile.width, toile.height);
  c.drawImage(image, 0, 0, toile.width, toile.height);
  image.close();
  return toile;
}

interface Morceau {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

/** Réunit les morceaux de texte d'une page de PDF en lignes, de haut en bas. */
export function lignesDuPdf(morceaux: readonly Morceau[], page: number, hauteur: number): LigneLue[] {
  const lignes: { y: number; h: number; m: Morceau[] }[] = [];
  for (const m of morceaux) {
    if (!m.str.trim()) continue;
    const y = m.transform[5];
    const h = m.height || Math.abs(m.transform[3]) || 10;
    const ligne = lignes.find((l) => Math.abs(l.y - y) < Math.min(l.h, h) * 0.5);
    if (ligne) ligne.m.push(m);
    else lignes.push({ y, h, m: [m] });
  }
  return lignes
    .sort((a, b) => b.y - a.y)
    .map(({ y, h, m }) => {
      m.sort((a, b) => a.transform[4] - b.transform[4]);
      let texte = "";
      let fin = -Infinity;
      for (const x of m) {
        const debut = x.transform[4];
        // Un même mot arrive parfois en plusieurs morceaux collés : l'espace se mesure.
        if (texte && debut - fin > h * 0.15 && !texte.endsWith(" ")) texte += " ";
        texte += x.str;
        fin = debut + x.width;
      }
      return { texte, page, x0: m[0].transform[4], x1: fin, y0: hauteur - y - h, y1: hauteur - y };
    });
}

async function lirePdf(contenu: ArrayBuffer, avancer: Avancer): Promise<TexteExtrait> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const tache = pdfjs.getDocument({ data: contenu, standardFontDataUrl: "/pdfjs/polices/", wasmUrl: "/pdfjs/wasm/" });
  let lecteur: LecteurOptique | null = null;
  try {
    const doc = await tache.promise.catch((e: unknown) => {
      throw new Error(e instanceof Error && e.name === "PasswordException" ? "Ce PDF est protégé par un mot de passe : enregistrez-en une copie sans mot de passe." : "Ce PDF est abîmé ou illisible.");
    });
    const total = Math.min(doc.numPages, PAGES_MAX);
    const lignes: LigneLue[] = [];
    let optiques = 0;
    let sautees = doc.numPages - total;
    let numero = 0;
    const progres = (p: number) => avancer(`Lecture de la page ${numero} sur ${total}`, (numero - 1 + p) / total);
    for (numero = 1; numero <= total; numero++) {
      progres(0);
      const page = await doc.getPage(numero);
      const base = page.getViewport({ scale: 1 });
      const { items } = await page.getTextContent();
      const texte = lignesDuPdf(items.filter((i): i is typeof i & Morceau => "str" in i), numero, base.height);
      if (texte.reduce((n, l) => n + l.texte.length, 0) >= TEXTE_MIN) {
        lignes.push(...texte);
        continue;
      }
      if (optiques >= PAGES_OPTIQUES_MAX) {
        sautees++;
        continue;
      }
      const toile = document.createElement("canvas");
      const viewport = page.getViewport({ scale: COTE_OPTIQUE / Math.max(base.width, base.height) });
      toile.width = Math.round(viewport.width);
      toile.height = Math.round(viewport.height);
      await page.render({ canvas: toile, viewport }).promise;
      lecteur ??= await ouvrirLecteur(progres);
      const lues = await lirePage(lecteur, toile, numero);
      if (lues.length > 0) optiques++;
      lignes.push(...lues);
      toile.width = toile.height = 0;
    }
    return { texte: reconstituer(lignes), optique: optiques > 0, avertissement: sautees > 0 ? `${sautees} page${sautees > 1 ? "s n'ont" : " n'a"} pas été lue${sautees > 1 ? "s" : ""} : complétez le texte à la main.` : null };
  } finally {
    await lecteur?.terminate();
    await tache.destroy();
  }
}

export async function extraireTexte(fichier: File, avancer: Avancer): Promise<TexteExtrait> {
  const type = typeImporte(fichier.name, new Uint8Array(await fichier.slice(0, 512).arrayBuffer()));
  if (!type) {
    const ancien = /\.(doc|rtf|odt)$/i.test(fichier.name);
    const iphone = /\.hei[cf]$/i.test(fichier.name);
    throw new Error(
      ancien ? "Ce format de traitement de texte ne se lit pas : enregistrez le document en .docx ou en PDF, puis réessayez." : iphone ? "Les photos HEIC ne se lisent pas : prenez la photo d'ici, ou enregistrez-la en JPEG." : "Choisissez une image (JPEG, PNG), un document Word (.docx) ou un PDF.",
    );
  }
  avancer("Ouverture du fichier", 0);
  let lu: TexteExtrait;
  if (type === "application/pdf") lu = await lirePdf(await fichier.arrayBuffer(), avancer);
  else if (type.startsWith("image/")) {
    const toile = await toileDe(fichier);
    const lecteur = await ouvrirLecteur((p) => avancer("Lecture du texte de l'image", p));
    try {
      lu = { texte: reconstituer(await lirePage(lecteur, toile, 1)), optique: true, avertissement: null };
    } finally {
      await lecteur.terminate();
    }
  } else lu = { texte: await lireTexte(await fichier.arrayBuffer(), type === "text/plain" ? "texte" : "docx"), optique: false, avertissement: null };
  if (lu.texte.replace(/\s/g, "").length < 20) throw new Error("Aucun texte lisible dans ce fichier. Reprenez la photo de près, bien à plat et bien éclairée, ou saisissez le courrier.");
  return lu;
}
