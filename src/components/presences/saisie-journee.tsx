"use client";

import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, CLASSE_CHAMP_COMPACT, Champ } from "@/components/ui/primitives";
import { pointerJournee } from "@/modules/presences/actions";

export interface LigneSaisieJournee {
  employeeId: string;
  nom: string;
  poste: string;
  /** Déjà pointé ce jour-là : heures reprises dans les champs. */
  arrivee: string | null;
  depart: string | null;
  /** Congé, permission ou férié ce jour-là : rappelé, la saisie reste possible. */
  note: string | null;
}

/**
 * Une journée entière, recopiée du cahier de présence : une ligne par
 * collaborateur, arrivée et départ. Une arrivée vide ne touche pas la ligne.
 */
export function SaisieJournee({ jour, lignes, heureArrivee, heureDepart }: { jour: string; lignes: LigneSaisieJournee[]; heureArrivee: string; heureDepart: string }) {
  const op = useOperation();
  const [heures, setHeures] = useState<Record<string, { arrivee: string; depart: string }>>(() =>
    Object.fromEntries(lignes.map((l) => [l.employeeId, { arrivee: l.arrivee ?? "", depart: l.depart ?? "" }])),
  );
  const changer = (id: string, champ: "arrivee" | "depart", valeur: string) => setHeures((h) => ({ ...h, [id]: { ...h[id], [champ]: valeur } }));
  const remplirVides = () =>
    setHeures((h) =>
      Object.fromEntries(
        Object.entries(h).map(([id, v]) => [id, v.arrivee ? v : { arrivee: heureArrivee, depart: v.depart || heureDepart }]),
      ),
    );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        op.lancer(() => pointerJournee(d));
      }}
      className="space-y-4"
    >
      <input type="hidden" name="jour" value={jour} />
      <div className="flex flex-wrap items-end gap-3 print:hidden">
        <div className="min-w-64 flex-1">
          <Champ libelle="Motif inscrit au journal">
            <input name="motif" required minLength={3} defaultValue="Reprise du cahier de présence" className={CLASSE_CHAMP} />
          </Champ>
        </div>
        <button type="button" onClick={remplirVides} className="h-cible rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-medium hover:bg-[var(--surface-creuse)]">
          Remplir les vides ({heureArrivee} – {heureDepart})
        </button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-[var(--filet)] bg-[var(--surface)]">
        <table className="w-full text-sm">
          <thead className="bg-[var(--surface-creuse)] text-left text-xs uppercase tracking-wider text-[var(--encre-faible)]">
            <tr>
              <th className="px-3 py-2">Collaborateur</th>
              <th className="px-3 py-2">Arrivée</th>
              <th className="px-3 py-2">Départ</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.employeeId} className="border-t border-[var(--filet)]">
                <td className="px-3 py-1.5">
                  <input type="hidden" name={`nom_${l.employeeId}`} value={l.nom} />
                  <span className="font-medium">{l.nom}</span>
                  <span className="block text-xs text-[var(--encre-faible)]">{l.poste}</span>
                </td>
                <td className="px-3 py-1.5">
                  <input
                    name={`arrivee_${l.employeeId}`}
                    type="time"
                    aria-label={`Arrivée de ${l.nom}`}
                    value={heures[l.employeeId]?.arrivee ?? ""}
                    onChange={(e) => changer(l.employeeId, "arrivee", e.target.value)}
                    className={CLASSE_CHAMP_COMPACT}
                  />
                </td>
                <td className="px-3 py-1.5">
                  <input
                    name={`depart_${l.employeeId}`}
                    type="time"
                    aria-label={`Départ de ${l.nom}`}
                    value={heures[l.employeeId]?.depart ?? ""}
                    onChange={(e) => changer(l.employeeId, "depart", e.target.value)}
                    className={CLASSE_CHAMP_COMPACT}
                  />
                </td>
                <td className="px-3 py-1.5 text-xs text-[var(--encre-douce)]">{l.arrivee ? `Déjà pointé${l.note ? ` · ${l.note}` : ""}` : l.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-[var(--encre-faible)] print:hidden">
        Laissez l&apos;arrivée vide pour un absent : il reste absent au registre. Une journée déjà pointée est corrigée avec ces heures.
      </p>
      <Retour resultat={op.resultat} />
      <div className="flex justify-end print:hidden">
        <button type="submit" disabled={op.enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
          {op.enCours ? "Enregistrement…" : "Enregistrer la journée"}
        </button>
      </div>
    </form>
  );
}
