"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";

/**
 * Les pages d'un PDF, l'une sous l'autre, avec un calque posé sur chacune :
 * les zones à placer, ou à remplir. Le navigateur sait afficher un PDF, mais
 * dans un cadre où l'on ne peut rien poser — et pas du tout sur la plupart
 * des téléphones.
 *
 * Seules les pages proches de l'écran sont dessinées : un contrat de cent
 * pages ne tient pas en images dans la mémoire d'un téléphone.
 */
export function PagesPdf({ url, calque, onEchec }: { url: string; calque: (page: number) => ReactNode; onEchec?: () => void }) {
  const [etat, setEtat] = useState<{ url: string; doc: PDFDocumentProxy; ratios: number[] } | null>(null);
  const [echec, setEchec] = useState(false);
  const signalerEchec = useRef(onEchec);
  useEffect(() => {
    signalerEchec.current = onEchec;
  });

  useEffect(() => {
    let actif = true;
    let tache: PDFDocumentLoadingTask | null = null;
    (async () => {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
      if (!actif) return;
      tache = pdfjs.getDocument({ url, standardFontDataUrl: "/pdfjs/polices/", wasmUrl: "/pdfjs/wasm/" });
      const doc = await tache.promise;
      const ratios: number[] = [];
      for (let n = 1; n <= doc.numPages; n++) {
        const v = (await doc.getPage(n)).getViewport({ scale: 1 });
        ratios.push(v.width / v.height);
      }
      if (actif) setEtat({ url, doc, ratios });
    })().catch((erreur) => {
      if (!actif) return;
      console.error("PDF illisible", erreur);
      setEchec(true);
      signalerEchec.current?.();
    });
    return () => {
      actif = false;
      void tache?.destroy();
    };
  }, [url]);

  if (echec) return <p className="rounded-xl bg-danger-50 px-4 py-3 text-sm font-medium text-danger-600">Le document ne s&apos;affiche pas. Rechargez la page.</p>;
  if (!etat || etat.url !== url) return <p className="py-16 text-center text-sm text-[var(--encre-faible)]">Ouverture du document…</p>;
  return (
    <div className="space-y-4">
      {etat.ratios.map((ratio, i) => (
        <Page key={i} doc={etat.doc} numero={i + 1} total={etat.ratios.length} ratio={ratio}>
          {calque(i + 1)}
        </Page>
      ))}
    </div>
  );
}

function Page({ doc, numero, total, ratio, children }: { doc: PDFDocumentProxy; numero: number; total: number; ratio: number; children: ReactNode }) {
  const cadre = useRef<HTMLDivElement>(null);
  const toile = useRef<HTMLCanvasElement>(null);
  const [proche, setProche] = useState(false);
  const [largeur, setLargeur] = useState(0);

  useEffect(() => {
    const c = cadre.current;
    if (!c) return;
    const vue = new IntersectionObserver(([e]) => setProche(e.isIntersecting), { rootMargin: "1000px 0px" });
    const taille = new ResizeObserver(([e]) => setLargeur(Math.round(e.contentRect.width)));
    vue.observe(c);
    taille.observe(c);
    return () => {
      vue.disconnect();
      taille.disconnect();
    };
  }, []);

  useEffect(() => {
    const t = toile.current;
    if (!t || !proche || largeur === 0) return;
    let rendu: RenderTask | null = null;
    let actif = true;
    void doc.getPage(numero).then((page) => {
      if (!actif) return;
      const echelle = (largeur / page.getViewport({ scale: 1 }).width) * Math.min(2, window.devicePixelRatio || 1);
      const viewport = page.getViewport({ scale: echelle });
      t.width = Math.round(viewport.width);
      t.height = Math.round(viewport.height);
      rendu = page.render({ canvas: t, viewport });
      // Un rendu interrompu par un défilement rapide rejette : ce n'est pas une panne.
      rendu.promise.catch(() => undefined);
    });
    return () => {
      actif = false;
      rendu?.cancel();
      t.width = 0;
      t.height = 0;
    };
  }, [doc, numero, proche, largeur]);

  return (
    <div>
      <div ref={cadre} data-page={numero} className="relative w-full overflow-hidden bg-white shadow-[0_1px_8px_rgb(15_34_54/0.18)]" style={{ aspectRatio: ratio }}>
        <canvas ref={toile} className="absolute inset-0 size-full" role="img" aria-label={`Page ${numero} du document`} />
        {children}
      </div>
      <p className="chiffres mt-1 text-center text-xs text-[var(--encre-faible)]">
        Page {numero} sur {total}
      </p>
    </div>
  );
}
