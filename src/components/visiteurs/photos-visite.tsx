"use client";

import { useState, useTransition } from "react";

import { Retour, type Resultat } from "@/components/ui/operations";
import { ouvrirPhotoVisite } from "@/modules/visiteurs/actions";
import type { CotePhoto } from "@/modules/visiteurs/regles";

const LIBELLES: Record<CotePhoto, string> = { recto: "Pièce — recto", verso: "Pièce — verso", visiteur: "Visiteur" };

/**
 * Les photos d'une visite d'avant le 29 décembre 2026 (il ne s'en prend plus) :
 * chacune s'ouvre au clic, par une adresse signée de deux minutes, et chaque
 * ouverture est tracée, jusqu'à leur effacement.
 */
export function PhotosVisite({ visiteId, presentes }: { visiteId: string; presentes: Record<CotePhoto, boolean> }) {
  const [vue, setVue] = useState<{ cote: CotePhoto; url: string } | null>(null);
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [enCours, demarrer] = useTransition();

  const ouvrir = (cote: CotePhoto) =>
    demarrer(async () => {
      const url = await ouvrirPhotoVisite(visiteId, cote);
      if (url) setVue({ cote, url });
      else setResultat({ ok: false, message: "Photo indisponible." });
    });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(LIBELLES) as CotePhoto[])
          .filter((c) => presentes[c])
          .map((c) => (
            <button key={c} type="button" disabled={enCours} onClick={() => ouvrir(c)} className="h-9 rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
              Voir : {LIBELLES[c]}
            </button>
          ))}
      </div>
      {vue && (
        <figure className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-2">
          {/* Adresse signée, valable deux minutes : pas d'optimisation d'image. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={vue.url} alt={LIBELLES[vue.cote]} className="max-h-[60vh] w-full rounded-lg object-contain" />
          <figcaption className="mt-1 flex justify-between text-xs text-[var(--encre-faible)]">
            {LIBELLES[vue.cote]}
            <button type="button" onClick={() => setVue(null)} className="hover:underline">
              Fermer
            </button>
          </figcaption>
        </figure>
      )}
      <Retour resultat={resultat} />
    </div>
  );
}
