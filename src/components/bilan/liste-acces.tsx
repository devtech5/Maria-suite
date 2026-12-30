"use client";

import { Retour, useOperation } from "@/components/ui/operations";
import type { CompteBilan } from "@/modules/bilan/acces";
import { deciderAcces } from "@/modules/bilan/actions";

export function ListeAcces({ comptes }: { comptes: CompteBilan[] }) {
  const op = useOperation();
  return (
    <div className="max-w-3xl">
      <Retour resultat={op.resultat} />
      <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)] px-4">
        {comptes.map((c) => (
          <li key={c.userId} className="flex items-center justify-between gap-4 py-3">
            <div className="min-w-0">
              <p className="font-semibold">{c.nom}</p>
              <p className="text-xs text-[var(--encre-faible)]">
                {c.role}, {c.ouvert ? "voit le bilan" : "ne voit pas le bilan"}
                {c.decide && " (votre choix)"}
              </p>
            </div>
            {c.verrouille ? (
              <span className="shrink-0 text-xs text-[var(--encre-faible)]">Toujours ouvert</span>
            ) : (
              <button
                type="button"
                role="switch"
                aria-checked={c.ouvert}
                aria-label={`Bilan ouvert à ${c.nom}`}
                disabled={op.enCours}
                onClick={() => op.lancer(() => deciderAcces(c.userId, !c.ouvert))}
                className="flex h-11 w-14 shrink-0 items-center justify-center disabled:opacity-50"
              >
                <span className={`flex h-6 w-11 items-center rounded-full p-0.5 transition-colors ${c.ouvert ? "justify-end bg-valide-500" : "justify-start bg-ardoise-300"}`}>
                  <span className="size-5 rounded-full bg-white shadow" />
                </span>
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
