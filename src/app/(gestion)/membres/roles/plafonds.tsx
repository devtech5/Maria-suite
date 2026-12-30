"use client";

import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { clavierMontant } from "@/lib/saisie-montant";

import { fixerPlafonds } from "./actions-plafonds";

export interface RolePlafonne {
  id: string;
  nom: string;
  plafond: number | null;
}

/**
 * Pouvoirs de dépense : jusqu'à quel montant chaque rôle approuve seul. Seuls
 * figurent les rôles qui approuvent des dépenses ou des bons.
 */
export function Plafonds({ roles }: { roles: RolePlafonne[] }) {
  const op = useOperation();
  const [saisie, setSaisie] = useState<Record<string, string>>(() => Object.fromEntries(roles.map((r) => [r.id, r.plafond === null ? "" : fmt(r.plafond)])));
  return (
    <section id="plafonds" className="mt-8">
      <h2 className="text-base font-semibold">Pouvoirs de dépense</h2>
      <p className="mb-3 mt-0.5 max-w-3xl text-sm text-[var(--encre-douce)]">
        Le montant le plus élevé que chaque rôle approuve seul : dépenses de projet, bons de caisse, bons de commande internes. Au-delà, la demande attend le propriétaire ou un rôle au plafond plus élevé. Un
        champ vide laisse le rôle sans plafond.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          op.lancer(() => fixerPlafonds(saisie));
        }}
      >
        <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
          {roles.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
              <label htmlFor={`plafond-${r.id}`} className="min-w-0 flex-1 basis-60 text-sm font-semibold">
                {r.nom}
              </label>
              <span className="flex w-full items-center gap-2 sm:w-64">
                <input
                  id={`plafond-${r.id}`}
                  inputMode={clavierMontant()}
                  placeholder="Sans plafond"
                  value={saisie[r.id]}
                  onChange={(e) => setSaisie((s) => ({ ...s, [r.id]: e.target.value }))}
                  className={`${CLASSE_CHAMP} chiffres text-right`}
                />
                <span className="text-sm text-[var(--encre-faible)]">{symboleCourt()}</span>
              </span>
            </li>
          ))}
        </ul>
        <button type="submit" disabled={op.enCours} className="h-cible mt-3 rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
          {op.enCours ? "Enregistrement…" : "Enregistrer les plafonds"}
        </button>
        <Retour resultat={op.resultat} />
      </form>
    </section>
  );
}
