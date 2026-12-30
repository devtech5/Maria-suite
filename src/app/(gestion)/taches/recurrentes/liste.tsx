"use client";

import { confirmer } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import type { RecurrenceVue } from "@/modules/taches/recurrences";
import { basculerRecurrence, supprimerRecurrence } from "@/modules/taches/recurrences-actions";
import { LIBELLE_FREQUENCE } from "@/modules/taches/recurrences-regles";

const BOUTON = "rounded-lg px-2.5 py-1 text-xs font-semibold disabled:opacity-50";

export function ListeRecurrences({ liste }: { liste: RecurrenceVue[] }) {
  const op = useOperation();
  return (
    <>
      {op.resultat && (
        <div className="mb-3">
          <Retour resultat={op.resultat} />
        </div>
      )}
      <Tableau>
        <thead>
          <tr>
            <Th>Tâche</Th>
            <Th>Fréquence</Th>
            <Th>Prochaine échéance</Th>
            <Th>Exécutée par</Th>
            <Th>État</Th>
          </tr>
        </thead>
        <tbody>
          {liste.map((r) => (
            <tr key={r.id} className={r.actif ? undefined : "opacity-70"}>
              <Td fort>
                {r.titre}
                <span className="block text-xs font-normal text-[var(--encre-faible)]">
                  {r.avanceJours === 0 ? "Créée le jour même" : `Créée ${r.avanceJours} jour${r.avanceJours > 1 ? "s" : ""} avant`}
                  {r.finLe && ` · jusqu'au ${fmtDateIso(r.finLe)}`}
                </span>
              </Td>
              <Td>{LIBELLE_FREQUENCE[r.frequence]}</Td>
              <Td chiffres>{r.actif ? fmtDateIso(r.prochaineEcheance) : "—"}</Td>
              <Td>{r.assignee}</Td>
              <Td>
                <Pastille ton={r.actif ? "valide" : "neutre"}>{r.actif ? "Active" : "Arrêtée"}</Pastille>
                {r.motifArret && <span className="mt-1 block text-xs text-[var(--encre-faible)]">{r.motifArret}</span>}
                <span className="mt-1 flex flex-wrap gap-1">
                  <button
                    type="button"
                    disabled={op.enCours}
                    onClick={() => op.lancer(() => basculerRecurrence(r.id, !r.actif))}
                    className={`${BOUTON} border border-[var(--filet)] hover:bg-[var(--surface-creuse)]`}
                  >
                    {r.actif ? "Suspendre" : "Reprendre"}
                  </button>
                  <button
                    type="button"
                    disabled={op.enCours}
                    onClick={async () => {
                      if (await confirmer(`Supprimer « ${r.titre} » ? Elle ne se répétera plus ; les tâches déjà créées restent.`)) op.lancer(() => supprimerRecurrence(r.id));
                    }}
                    className={`${BOUTON} text-danger-600 hover:bg-danger-50`}
                  >
                    Supprimer
                  </button>
                </span>
              </Td>
            </tr>
          ))}
        </tbody>
      </Tableau>
    </>
  );
}
