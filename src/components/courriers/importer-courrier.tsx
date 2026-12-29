"use client";

import Link from "next/link";
import { useRef, useState, type DragEvent } from "react";

import { refusTailleFichier } from "@/lib/taille-fichiers";
import { analyserCourrier, type CourrierLu } from "@/modules/courriers/lecture";
import { EXTENSIONS_IMPORT } from "@/modules/courriers/regles";

import { extraireTexte } from "./extraire";

export interface Import {
  fichier: File;
  courrier: CourrierLu;
  optique: boolean;
  avertissement: string | null;
}

const BOUTON = "h-cible inline-flex cursor-pointer items-center justify-center rounded-lg px-4 text-sm font-semibold";

/** Choisir ou photographier un courrier, et en récupérer le contenu sans quitter la page. */
export function ImporterCourrier({ onLu }: { onLu: (r: Import) => void }) {
  const [etape, setEtape] = useState<{ nom: string; texte: string; fraction: number } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [survol, setSurvol] = useState(false);
  const occupe = useRef(false);

  async function lire(fichier: File | undefined) {
    if (!fichier || occupe.current) return;
    setErreur(null);
    const refus = refusTailleFichier(fichier.name, fichier.size);
    if (refus) return setErreur(refus);
    occupe.current = true;
    try {
      const lu = await extraireTexte(fichier, (texte, fraction) => setEtape({ nom: fichier.name, texte, fraction }));
      onLu({ fichier, courrier: analyserCourrier(lu.texte), optique: lu.optique, avertissement: lu.avertissement });
    } catch (e) {
      console.error("Courrier illisible", e);
      setErreur(e instanceof Error && e.message.length < 240 ? e.message : "Ce fichier n'a pas pu être lu.");
    } finally {
      occupe.current = false;
      setEtape(null);
    }
  }

  const deposer = (e: DragEvent) => {
    e.preventDefault();
    setSurvol(false);
    void lire(e.dataTransfer.files[0]);
  };

  return (
    <div className="mx-auto max-w-2xl">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setSurvol(true);
        }}
        onDragLeave={() => setSurvol(false)}
        onDrop={deposer}
        className={`rounded-2xl border-2 border-dashed px-5 py-10 text-center ${survol ? "border-marque-500 bg-marque-50" : "border-[var(--filet)] bg-[var(--surface)]"}`}
      >
        {etape ? (
          <div role="status">
            <p className="font-semibold">{etape.texte}…</p>
            <p className="mt-1 truncate text-sm text-[var(--encre-douce)]">{etape.nom}</p>
            <div className="mx-auto mt-4 h-2 max-w-sm overflow-hidden rounded-full bg-[var(--surface-creuse)]">
              <div className="h-full rounded-full bg-marque-600 transition-[width]" style={{ width: `${Math.max(4, Math.round(etape.fraction * 100))}%` }} />
            </div>
          </div>
        ) : (
          <>
            <p className="text-base font-semibold">Déposez votre courrier ici</p>
            <p className="mt-1 text-sm text-[var(--encre-douce)]">Photo ou scan, Word (.docx) ou PDF : son contenu est récupéré et posé sur le papier à en-tête.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <label className={`${BOUTON} bg-marque-600 text-white hover:bg-marque-700`}>
                Choisir un fichier
                <input
                  type="file"
                  accept={[...EXTENSIONS_IMPORT.map((e) => `.${e}`), "image/*"].join(",")}
                  className="sr-only"
                  onChange={(e) => {
                    void lire(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              <label className={`${BOUTON} border border-[var(--filet)] hover:bg-[var(--surface-creuse)] lg:hidden`}>
                Prendre une photo
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  onChange={(e) => {
                    void lire(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </>
        )}
      </div>
      {erreur && (
        <p role="alert" className="mt-3 rounded-lg bg-danger-50 px-3 py-2 text-sm font-medium text-danger-600">
          {erreur}
        </p>
      )}
      <p className="mt-4 text-sm text-[var(--encre-douce)]">
        La lecture se fait sur votre appareil : le courrier n&apos;est confié à aucun service extérieur. Une photo se lit mieux de près, à plat et bien éclairée. Les textes manuscrits ne se lisent pas.
      </p>
      <p className="mt-2 text-sm text-[var(--encre-douce)]">
        Un courrier reçu de l&apos;extérieur, à garder tel quel, s&apos;enregistre plutôt au registre « Courrier et colis ».{" "}
        <Link href="/courriers/nouveau" className="font-semibold text-marque-600 hover:underline">
          Saisir le courrier
        </Link>
      </p>
    </div>
  );
}
