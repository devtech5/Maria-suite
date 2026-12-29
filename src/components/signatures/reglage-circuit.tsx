"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { avertir } from "@/components/ui/dialogues";
import { CLASSE_CHAMP_COMPACT } from "@/components/ui/primitives";
import { reglerCircuit } from "@/modules/documents/visas/actions";
import type { TypeFiche } from "@/modules/documents/visas/regles";

interface Etape {
  place: string;
  qualite: string;
  nom?: string | null;
}

const PETIT = "inline-flex size-cible items-center justify-center rounded-lg border border-[var(--filet)] text-sm hover:bg-[var(--surface-creuse)] disabled:opacity-30";

/** Le circuit d'une fiche : ses cases dans l'ordre, qu'on déplace, retire ou complète d'un poste. */
export function ReglageCircuit({ type, titre, depart, postes, etapes, dansLOrdre }: { type: TypeFiche; titre: string; depart: Etape[]; postes: Etape[]; etapes: string[] | null; dansLOrdre: boolean }) {
  const connues = new Map([...depart, ...postes].map((e) => [e.place, e]));
  const initiales = (etapes ?? depart.map((d) => d.place)).filter((p) => connues.has(p));
  const [liste, setListe] = useState(initiales);
  const [ordre, setOrdre] = useState(dansLOrdre);
  const [enCours, demarrer] = useTransition();
  const router = useRouter();
  const change = ordre !== dansLOrdre || liste.join() !== initiales.join();
  const libres = [...depart, ...postes].filter((e) => !liste.includes(e.place));

  const deplacer = (i: number, pas: number) => {
    const l = [...liste];
    [l[i], l[i + pas]] = [l[i + pas], l[i]];
    setListe(l);
  };
  const enregistrer = (e: string[] | null) =>
    demarrer(async () => {
      const r = await reglerCircuit({ type, etapes: e?.map((place) => ({ place })) ?? null, dansLOrdre: e ? ordre : true });
      if (r.ok) router.refresh();
      else await avertir(r.message);
    });

  return (
    <details className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] open:shadow-sm">
      <summary className="cursor-pointer p-4">
        <span className="font-semibold">{titre}</span>
        {etapes && <span className="ml-2 rounded-full bg-[var(--surface-creuse)] px-2 py-0.5 text-xs font-medium">Réglé</span>}
        <span className="mt-0.5 block text-sm text-[var(--encre-douce)]">{initiales.map((p) => connues.get(p)!.qualite).join(dansLOrdre ? ", puis " : ", ")}</span>
      </summary>
      <div className="border-t border-[var(--filet)] p-4">
        <ol className="space-y-2">
          {liste.map((place, i) => {
            const e = connues.get(place)!;
            return (
              <li key={place} className="flex items-center gap-2">
                <span className="chiffres w-6 shrink-0 text-center text-sm text-[var(--encre-faible)]">{i + 1}</span>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-medium">{e.qualite}</span>
                  {e.nom && <span className="block text-xs text-[var(--encre-faible)]">{e.nom}</span>}
                </span>
                <button type="button" className={PETIT} disabled={i === 0} onClick={() => deplacer(i, -1)} aria-label={`Monter ${e.qualite}`}>
                  ↑
                </button>
                <button type="button" className={PETIT} disabled={i === liste.length - 1} onClick={() => deplacer(i, 1)} aria-label={`Descendre ${e.qualite}`}>
                  ↓
                </button>
                <button type="button" className={PETIT} disabled={liste.length === 1} onClick={() => setListe(liste.filter((p) => p !== place))} aria-label={`Retirer ${e.qualite}`}>
                  ✕
                </button>
              </li>
            );
          })}
        </ol>
        {libres.length > 0 && liste.length < 12 && (
          <select value="" onChange={(ev) => ev.target.value && setListe([...liste, ev.target.value])} aria-label="Ajouter un signataire" className={`${CLASSE_CHAMP_COMPACT} mt-3 w-full sm:w-80`}>
            <option value="">Ajouter un signataire…</option>
            {libres.map((e) => (
              <option key={e.place} value={e.place}>
                {e.qualite}
                {e.nom ? ` (${e.nom})` : ""}
              </option>
            ))}
          </select>
        )}
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={ordre} onChange={(ev) => setOrdre(ev.target.checked)} className="size-5" />
          Chacun attend que le précédent ait signé
        </label>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={!change || enCours} onClick={() => enregistrer(liste)} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white disabled:opacity-40">
            Enregistrer ce circuit
          </button>
          {etapes && (
            <button type="button" disabled={enCours} onClick={() => enregistrer(null)} className="h-cible rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold">
              Revenir à l&apos;ordre de départ
            </button>
          )}
        </div>
      </div>
    </details>
  );
}
