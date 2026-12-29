/** Plus grand côté d'une photo envoyée : nette sur une page A4, légère pour le réseau d'un chantier. */
const COTE_MAX = 1600;

/** Réduit une photo choisie ou prise, en JPEG. Lève si l'image ne se lit pas. */
export async function reduirePhoto(fichier: Blob): Promise<Blob> {
  const image = await createImageBitmap(fichier, { imageOrientation: "from-image" });
  try {
    const echelle = Math.min(1, COTE_MAX / Math.max(image.width, image.height));
    const toile = document.createElement("canvas");
    toile.width = Math.round(image.width * echelle);
    toile.height = Math.round(image.height * echelle);
    toile.getContext("2d")?.drawImage(image, 0, 0, toile.width, toile.height);
    const reduite = await new Promise<Blob | null>((fin) => toile.toBlob(fin, "image/jpeg", 0.82));
    if (!reduite) throw new Error("Photo illisible.");
    return reduite;
  } finally {
    image.close();
  }
}
