"use client";

import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP } from "@/components/ui/primitives";
import { modifierTextes } from "@/lib/reglages-actions";

/** Les intitulés du navigateur viennent avec la page : on la relit entière, le temps de lire la réponse. */
const rechargerBientot = () => void window.setTimeout(() => window.location.reload(), 900);

interface Ligne {
  de: string;
  vers: string;
}

export function FormulaireTextes({ initial, propositions }: { initial: Ligne[]; propositions: string[] }) {
  const op = useOperation();
  const [lignes, setLignes] = useState<Ligne[]>(initial.length > 0 ? initial : [{ de: "", vers: "" }]);
  const poser = (i: number, champ: keyof Ligne, valeur: string) => setLignes((l) => l.map((x, j) => (j === i ? { ...x, [champ]: valeur } : x)));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        op.lancer(() => modifierTextes(lignes), rechargerBientot);
      }}
      className="space-y-5 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 sm:p-6"
    >
      <p className="max-w-prose text-sm text-[var(--encre-douce)]">
        Recopiez l&apos;intitulé tel qu&apos;il est écrit à l&apos;écran, majuscules comprises : un menu, un bouton, un titre, le nom d&apos;un champ. Il est remplacé partout où il figure en entier, documents imprimés compris.
      </p>
      <datalist id="intitules-connus">
        {propositions.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <ul className="space-y-3">
        {lignes.map((l, i) => (
          <li key={i} className="grid gap-2 rounded-lg border border-[var(--filet)] p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end sm:gap-3 sm:border-0 sm:p-0">
            <label className="text-xs font-medium text-[var(--encre-douce)]">
              À l&apos;écran aujourd&apos;hui
              <input list="intitules-connus" maxLength={300} value={l.de} onChange={(e) => poser(i, "de", e.target.value)} className={`${CLASSE_CHAMP} mt-1`} />
            </label>
            <label className="text-xs font-medium text-[var(--encre-douce)]">
              Chez vous
              <input maxLength={300} value={l.vers} onChange={(e) => poser(i, "vers", e.target.value)} className={`${CLASSE_CHAMP} mt-1`} />
            </label>
            <button type="button" onClick={() => setLignes((x) => x.filter((_, j) => j !== i))} className="h-cible rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
              Retirer
            </button>
          </li>
        ))}
      </ul>
      <Retour resultat={op.resultat} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={op.enCours} className="h-cible w-full rounded-lg bg-marque-600 px-5 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto">
          {op.enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
        <button type="button" onClick={() => setLignes((l) => [...l, { de: "", vers: "" }])} className="h-cible w-full rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)] sm:w-auto">
          Ajouter un intitulé
        </button>
      </div>
    </form>
  );
}
