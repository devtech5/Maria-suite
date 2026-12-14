"use client";

import { useEffect, useState } from "react";

/**
 * Le logo du papier à en-tête, débarrassé de ses marges.
 *
 * Un logo déposé porte souvent un large cadre vide (transparent ou blanc)
 * autour du dessin : posé dans la boîte de l'en-tête, le dessin n'en occupe
 * alors qu'une fraction et paraît minuscule. Le navigateur repère ici la
 * zone réellement dessinée et ne garde qu'elle, avec une fine respiration ;
 * le dessin remplit ainsi la boîte quelle que soit l'image déposée.
 *
 * Tant que le recadrage n'a pas eu lieu (rendu serveur, image distante
 * illisible), l'image s'affiche telle quelle : rien ne casse.
 *
 * Un SVG n'est jamais recadré : le passer par un canevas le figerait en
 * pixels, et il perdrait à l'impression la netteté qui fait son intérêt.
 * Son cadre (`viewBox`) est réglé serré une fois pour toutes.
 */
export function LogoEntete({ src, alt, className }: { src: string; alt: string; className?: string }) {
  // Le recadrage garde la source dont il vient : une autre image (logo
  // remplacé, retiré) ne montre jamais l'ancien.
  const [recadre, setRecadre] = useState<{ source: string; url: string } | null>(null);

  useEffect(() => {
    if (estVectoriel(src)) return;
    let annule = false;
    const img = new Image();
    img.onload = () => {
      if (annule) return;
      const url = recadrer(img);
      if (url && !annule) setRecadre({ source: src, url });
    };
    img.src = src;
    return () => {
      annule = true;
    };
  }, [src]);

  // eslint-disable-next-line @next/next/no-img-element -- data URL ou SVG statique, rien à optimiser
  return <img src={recadre?.source === src ? recadre.url : src} alt={alt} className={className} />;
}

/** Un SVG, servi par fichier ou en data URL : il reste vectoriel. */
function estVectoriel(src: string): boolean {
  return /^data:image\/svg\+xml[;,]/i.test(src) || /\.svg(?:[?#]|$)/i.test(src);
}

/** Seuil au-dessus duquel un pixel compte comme fond blanc. */
const BLANC = 245;

function recadrer(img: HTMLImageElement): string | null {
  // Un SVG sans dimensions intrinsèques se rastérise à une taille confortable.
  const largeur = img.naturalWidth || 600;
  const hauteur = img.naturalHeight || 600;
  const echelle = Math.min(4, 1200 / Math.max(largeur, hauteur));
  const w = Math.max(1, Math.round(largeur * echelle));
  const h = Math.max(1, Math.round(hauteur * echelle));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  let donnees: Uint8ClampedArray;
  try {
    donnees = ctx.getImageData(0, 0, w, h).data;
  } catch {
    return null; // image d'une autre origine : le canevas est verrouillé
  }

  let haut = h;
  let bas = -1;
  let gauche = w;
  let droite = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      const a = donnees[k + 3];
      if (a < 16) continue;
      // Blanc, opaque ou non : invisible sur la feuille, il compte comme fond.
      if (donnees[k] > BLANC && donnees[k + 1] > BLANC && donnees[k + 2] > BLANC) continue;
      if (y < haut) haut = y;
      if (y > bas) bas = y;
      if (x < gauche) gauche = x;
      if (x > droite) droite = x;
    }
  }
  if (bas < 0) return null; // image vide

  const marge = Math.round(Math.max(droite - gauche, bas - haut) * 0.02);
  const x0 = Math.max(0, gauche - marge);
  const y0 = Math.max(0, haut - marge);
  const x1 = Math.min(w, droite + 1 + marge);
  const y1 = Math.min(h, bas + 1 + marge);
  // Déjà serré : inutile de produire une copie.
  if ((x1 - x0) * (y1 - y0) > 0.92 * w * h) return null;

  const sortie = document.createElement("canvas");
  sortie.width = x1 - x0;
  sortie.height = y1 - y0;
  sortie.getContext("2d")?.drawImage(canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
  return sortie.toDataURL("image/png");
}
