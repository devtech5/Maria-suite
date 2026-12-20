"use client";

import { useState } from "react";

import { CLASSE_CHAMP } from "@/components/ui/primitives";
import { DESCRIPTION_MAX, estListe, listeEnTexte, pointsDeListe, POINTS_MAX, type PointListe } from "@/modules/taches/mise-en-forme";

type Forme = "texte" | "liste";

/**
 * Les précisions d'une tâche, sous l'une de deux formes : un texte explicatif,
 * aussi long qu'il faut, ou une liste de points qui se cochent ensuite un à un.
 * Les deux partent dans le même champ `description` : la liste s'y écrit une
 * case par ligne (`[ ] point`), comme les check-lists des mises à jour.
 */
export function ChampDescription({ initial, libelle }: { initial: string | null | undefined; libelle: string }) {
  const [forme, setForme] = useState<Forme>(estListe(initial) ? "liste" : "texte");
  const [texte, setTexte] = useState(initial ?? "");
  const [points, setPoints] = useState<PointListe[]>(() => {
    const depart = estListe(initial) ? pointsDeListe(initial) : [];
    return depart.length > 0 ? depart : [{ texte: "", fait: false }];
  });

  const changerForme = (suivante: Forme) => {
    if (suivante === forme) return;
    if (suivante === "liste") {
      // Le texte saisi devient un point par ligne, puces et numéros retirés.
      const lignes = texte
        .split("\n")
        .map((l) => l.replace(/^\s*(?:[-•]|\d{1,3}[.)]|\[( |x|X)\])\s*/, "").trim())
        .filter((l) => l !== "")
        .slice(0, POINTS_MAX);
      const repris = pointsDeListe(texte);
      setPoints(estListe(texte) && repris.length > 0 ? repris : lignes.length > 0 ? lignes.map((l) => ({ texte: l, fait: false })) : [{ texte: "", fait: false }]);
    } else {
      // La liste devient un texte à puces, qui reste modifiable librement.
      const remplis = points.filter((p) => p.texte.trim() !== "");
      if (remplis.length > 0) setTexte(remplis.map((p) => `- ${p.texte.trim()}`).join("\n"));
    }
    setForme(suivante);
  };

  const modifier = (i: number, valeur: string) => setPoints((ps) => ps.map((p, j) => (j === i ? { ...p, texte: valeur } : p)));
  const ajouterApres = (i: number) =>
    setPoints((ps) => (ps.length >= POINTS_MAX ? ps : [...ps.slice(0, i + 1), { texte: "", fait: false }, ...ps.slice(i + 1)]));
  const retirer = (i: number) => setPoints((ps) => (ps.length <= 1 ? [{ texte: "", fait: false }] : ps.filter((_, j) => j !== i)));

  const valeur = forme === "liste" ? listeEnTexte(points) : texte;
  const bouton = (f: Forme, nom: string) => (
    <button
      type="button"
      onClick={() => changerForme(f)}
      aria-pressed={forme === f}
      className={`h-7 rounded-md px-2.5 text-xs font-semibold ${forme === f ? "bg-[var(--surface)] text-[var(--encre)] shadow-sm" : "text-[var(--encre-douce)] hover:text-[var(--encre)]"}`}
    >
      {nom}
    </button>
  );

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <span className={libelle}>Précisions</span>
        <span role="group" aria-label="Forme des précisions" className="inline-flex gap-0.5 rounded-lg bg-[var(--surface-creuse)] p-0.5">
          {bouton("texte", "Texte explicatif")}
          {bouton("liste", "Liste de points")}
        </span>
      </div>
      <input type="hidden" name="description" value={valeur} />
      {forme === "texte" ? (
        <>
          <textarea
            aria-label="Précisions de la tâche"
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
            maxLength={DESCRIPTION_MAX}
            rows={Math.min(14, Math.max(3, texte.split("\n").length + 1))}
            placeholder="Expliquez la tâche aussi longuement qu'il faut : contexte, étapes, consignes…"
            className={`${CLASSE_CHAMP} h-auto py-2 leading-relaxed`}
          />
          <p className="mt-1 text-[11px] text-[var(--encre-faible)]">
            « - » en début de ligne pour une puce, « [ ] » pour une case à cocher, **gras**. {texte.length > DESCRIPTION_MAX * 0.8 && `${texte.length} / ${DESCRIPTION_MAX} caractères.`}
          </p>
        </>
      ) : (
        <ul className="space-y-1 rounded-lg border border-[var(--filet)] p-1.5">
          {points.map((p, i) => (
            <li key={i} className="flex items-center gap-2">
              <span aria-hidden className="pl-1 text-[var(--encre-faible)]">
                {p.fait ? "☑" : "☐"}
              </span>
              <input
                value={p.texte}
                onChange={(e) => modifier(i, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    ajouterApres(i);
                    // Le nouveau point prend la main au rendu suivant.
                    const liste = e.currentTarget.closest("ul");
                    requestAnimationFrame(() => liste?.querySelectorAll<HTMLInputElement>("input")[i + 1]?.focus());
                  }
                  if (e.key === "Backspace" && p.texte === "" && points.length > 1) {
                    e.preventDefault();
                    retirer(i);
                    const liste = e.currentTarget.closest("ul");
                    requestAnimationFrame(() => liste?.querySelectorAll<HTMLInputElement>("input")[Math.max(0, i - 1)]?.focus());
                  }
                }}
                maxLength={500}
                aria-label={`Point ${i + 1}`}
                placeholder={i === 0 ? "Premier point, puis Entrée pour le suivant" : "Point suivant"}
                className="h-8 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-2 text-sm outline-none hover:border-[var(--filet)] focus:border-[#1f76f0]"
              />
              <button
                type="button"
                onClick={() => retirer(i)}
                aria-label={`Retirer le point ${i + 1}`}
                className="size-7 shrink-0 rounded-md text-[var(--encre-faible)] hover:bg-[var(--surface-creuse)] hover:text-danger-600"
              >
                ×
              </button>
            </li>
          ))}
          {points.length < POINTS_MAX && (
            <li>
              <button
                type="button"
                onClick={() => ajouterApres(points.length - 1)}
                className="h-8 rounded-md px-2 text-sm font-medium text-[#1f76f0] hover:bg-[var(--surface-creuse)]"
              >
                + Ajouter un point
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
