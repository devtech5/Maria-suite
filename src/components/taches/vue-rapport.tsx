import { Pastille, type TonPastille } from "@/components/ui/primitives";
import { LIBELLE_STATUT_LIGNE, LIBELLE_STATUT_RAPPORT, formatDuree, type LigneRapport, type StatutLigne, type StatutRapport } from "@/modules/taches/rapports-regles";

export const TON_STATUT_RAPPORT: Record<StatutRapport, TonPastille> = { brouillon: "neutre", soumis: "alerte", valide: "valide", a_reprendre: "danger" };
const TON_LIGNE: Record<StatutLigne, TonPastille> = { en_cours: "alerte", terminee: "valide", bloquee: "danger" };

export function PastilleRapport({ statut }: { statut: StatutRapport }) {
  return <Pastille ton={TON_STATUT_RAPPORT[statut]}>{LIBELLE_STATUT_RAPPORT[statut]}</Pastille>;
}

/** Un rapport en lecture : ses lignes, ses blocages, le programme du lendemain. */
export function VueRapport({ lignes, minutes, difficultes, prevuDemain }: { lignes: LigneRapport[]; minutes: number; difficultes: string | null; prevuDemain: string | null }) {
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-[11px] font-bold uppercase tracking-wider text-[var(--encre-faible)]">
              <th className="border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3.5 py-2.5">Tâche ou activité</th>
              <th className="border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3.5 py-2.5">Statut</th>
              <th className="border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3.5 py-2.5 text-right">Avancement</th>
              <th className="border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3.5 py-2.5 text-right">Temps</th>
              <th className="border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3.5 py-2.5">Ce qui a été fait</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((l, i) => (
              <tr key={i} className="align-top">
                <td className="border-b border-[var(--filet)] px-3.5 py-2.5">
                  <p className="font-semibold">{l.libelle}</p>
                  <p className="chiffres text-xs text-[var(--encre-faible)]">{l.numero ?? "Hors tâche"}</p>
                </td>
                <td className="border-b border-[var(--filet)] px-3.5 py-2.5">
                  <Pastille ton={TON_LIGNE[l.statut]}>{LIBELLE_STATUT_LIGNE[l.statut]}</Pastille>
                </td>
                <td className="chiffres border-b border-[var(--filet)] px-3.5 py-2.5 text-right">{l.avancement === null ? "—" : `${l.avancement} %`}</td>
                <td className="chiffres border-b border-[var(--filet)] px-3.5 py-2.5 text-right">{formatDuree(l.minutes)}</td>
                <td className="whitespace-pre-line border-b border-[var(--filet)] px-3.5 py-2.5">{l.commentaire || "—"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3} className="px-3.5 py-2.5 text-right font-semibold">
                Total
              </td>
              <td className="chiffres px-3.5 py-2.5 text-right font-bold">{formatDuree(minutes)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4">
          <p className="text-sm font-semibold">Difficultés ou blocages</p>
          <p className="mt-1 whitespace-pre-line text-sm text-[var(--encre-douce)]">{difficultes || "Aucune."}</p>
        </div>
        <div className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4">
          <p className="text-sm font-semibold">Prévu demain</p>
          <p className="mt-1 whitespace-pre-line text-sm text-[var(--encre-douce)]">{prevuDemain || "—"}</p>
        </div>
      </div>
    </div>
  );
}
