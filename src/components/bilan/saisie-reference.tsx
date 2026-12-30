"use client";

import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP } from "@/components/ui/primitives";
import { enregistrerReference } from "@/modules/bilan/actions";
import { CLES_BILAN, definition, ORDRE_SECTEURS, SECTEURS, type Saisies } from "@/modules/bilan/regles";
import { symboleDevise } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie } from "@/lib/saisie-montant";

const unites = () => ({ montant: symboleDevise(), nombre: "", taux: "%" }) as const;

export function SaisieReference({ exercice, valeurs, source }: { exercice: number; valeurs: Saisies; source: string }) {
  const op = useOperation();
  const [champs, setChamps] = useState<Record<string, string>>(() => Object.fromEntries(CLES_BILAN.map((c) => [c, valeurs[c] === undefined ? "" : definition(c).unite === "montant" ? montantEnSaisie(valeurs[c]) : String(valeurs[c])])));
  const [origine, setOrigine] = useState(source);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        op.lancer(() => enregistrerReference(exercice, champs, origine));
      }}
      className="space-y-5"
    >
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {ORDRE_SECTEURS.map((s) => (
          <fieldset key={s} className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] px-4 py-3">
            <legend className="px-1 text-sm font-semibold">{SECTEURS[s]}</legend>
            <ul className="space-y-2">
              {CLES_BILAN.filter((c) => definition(c).secteur === s).map((c) => {
                const d = definition(c);
                return (
                  <li key={c} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <label htmlFor={`ref-${c}`} className="min-w-0 flex-1 basis-48 text-sm">
                      {d.libelle}
                      {d.nature === "photo" && <span className="block text-xs text-[var(--encre-faible)]">au 31/12/{exercice}</span>}
                    </label>
                    <span className="flex w-full items-center gap-2 sm:w-56">
                      <input id={`ref-${c}`} inputMode={clavierMontant()} value={champs[c]} onChange={(e) => setChamps((v) => ({ ...v, [c]: e.target.value }))} className={`${CLASSE_CHAMP} chiffres text-right`} />
                      <span className="w-10 text-xs text-[var(--encre-faible)]">{unites()[d.unite]}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        ))}
      </div>
      <div className="max-w-xl">
        <label htmlFor="ref-source" className="mb-1 block text-sm font-semibold">
          D&apos;où viennent ces chiffres ?
        </label>
        <input id="ref-source" maxLength={200} value={origine} onChange={(e) => setOrigine(e.target.value)} placeholder={`Par exemple : états financiers ${exercice}`} className={CLASSE_CHAMP} />
      </div>
      <button type="submit" disabled={op.enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
        {op.enCours ? "Enregistrement…" : `Enregistrer les chiffres ${exercice}`}
      </button>
      <Retour resultat={op.resultat} />
    </form>
  );
}
