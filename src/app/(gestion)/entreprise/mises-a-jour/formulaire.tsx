"use client";

import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { MODES_MISE_A_JOUR, type ModeMiseAJour } from "@/lib/version";
import { choisirModeMiseAJour, demanderMiseAJour } from "@/modules/support/actions";

const BOUTON = "h-cible w-full rounded-lg bg-marque-600 px-5 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto";

export function FormulaireMode({ initial }: { initial: ModeMiseAJour }) {
  const op = useOperation();
  const [mode, setMode] = useState(initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        op.lancer(() => choisirModeMiseAJour(mode));
      }}
      className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 sm:p-6"
    >
      <fieldset>
        <legend className="text-sm font-semibold">Quand une nouvelle version est installée</legend>
        <div className="mt-3 space-y-2">
          {(Object.keys(MODES_MISE_A_JOUR) as ModeMiseAJour[]).map((cle) => (
            <label key={cle} className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--filet)] p-3 has-[:checked]:border-marque-600">
              <input type="radio" name="mode" value={cle} checked={mode === cle} onChange={() => setMode(cle)} className="mt-1 size-4 shrink-0" />
              <span className="min-w-0 text-sm">
                <span className="block font-medium">{MODES_MISE_A_JOUR[cle].libelle}</span>
                <span className="mt-0.5 block text-[var(--encre-douce)]">{MODES_MISE_A_JOUR[cle].precision}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Retour resultat={op.resultat} />
      <button type="submit" disabled={op.enCours || mode === initial} className={`mt-4 ${BOUTON}`}>
        {op.enCours ? "Enregistrement…" : "Enregistrer"}
      </button>
    </form>
  );
}

export function DemandeVersion({ quand, demandee }: { quand: string; demandee: boolean }) {
  const op = useOperation();
  return (
    <div className="mt-3 rounded-xl bg-[var(--surface-creuse)] p-3">
      <p className="text-sm font-medium">{`Une nouvelle version est disponible, du ${quand}.`}</p>
      {demandee ? (
        <p className="mt-1 text-sm text-[var(--encre-douce)]">Mise à jour demandée. L&apos;éditeur sauvegarde vos données avant de l&apos;installer.</p>
      ) : (
        <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => demanderMiseAJour())} className={`mt-3 ${BOUTON}`}>
          {op.enCours ? "Envoi…" : "Demander la mise à jour"}
        </button>
      )}
      <Retour resultat={op.resultat} />
    </div>
  );
}
