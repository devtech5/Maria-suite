import { Pastille, type TonPastille } from "@/components/ui/primitives";
import { LIBELLE_PRIORITE } from "@/modules/taches/calcul";
import { LIBELLE_ISSUE, LIBELLE_MENTION, POIDS_PRIORITE, TON_MENTION, issueDe, mentionDe, type IssueTache, type TacheEvaluee } from "@/modules/taches/evaluations-regles";

const TON_ISSUE: Record<IssueTache, TonPastille> = { a_temps: "valide", en_retard: "alerte", non_terminee: "danger", pas_encore_due: "neutre" };

/** La mention d'une note, en pastille. Rien sans note. */
export function PastilleMention({ note }: { note: number | null }) {
  if (note === null) return <span className="text-[var(--encre-faible)]">–</span>;
  const m = mentionDe(note);
  return <Pastille ton={TON_MENTION[m]}>{LIBELLE_MENTION[m]}</Pastille>;
}

/** Barre de pourcentage, avec le chiffre à droite. */
export function BarrePourcent({ valeur }: { valeur: number }) {
  const ton = valeur >= 80 ? "bg-valide-600" : valeur >= 50 ? "bg-alerte-600" : "bg-danger-600";
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--surface-creuse)]">
        <span className={`block h-full rounded-full ${ton}`} style={{ width: `${Math.min(100, Math.max(0, valeur))}%` }} />
      </span>
      <span className="chiffres font-semibold">{valeur} %</span>
    </span>
  );
}

const TH = "border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3.5 py-2.5";
const TD = "border-b border-[var(--filet)] px-3.5 py-2.5";
const fr = (j: string | null) => (j ? j.split("-").reverse().join("/") : "—");

/** Les tâches d'une évaluation, avec leur poids et ce qu'elles ont donné au jour du calcul. */
export function TableauTachesEvaluees({ taches, calculeAu, fin }: { taches: TacheEvaluee[]; calculeAu: string; fin: string }) {
  if (taches.length === 0) return <p className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 text-sm text-[var(--encre-douce)]">Aucune tâche fixée sur la période.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
      <table className="w-full min-w-[680px] border-collapse text-sm">
        <thead>
          <tr className="text-left text-[11px] font-bold uppercase tracking-wider text-[var(--encre-faible)]">
            <th className={TH}>Tâche</th>
            <th className={TH}>Priorité (poids)</th>
            <th className={TH}>Échéance</th>
            <th className={TH}>Terminée le</th>
            <th className={TH}>Résultat</th>
          </tr>
        </thead>
        <tbody>
          {taches.map((t) => {
            const issue = issueDe(t, calculeAu, fin);
            return (
              <tr key={t.id}>
                <td className={TD}>
                  <p className="font-semibold">{t.titre}</p>
                  <p className="chiffres text-xs text-[var(--encre-faible)]">{t.numero}</p>
                </td>
                <td className={TD}>
                  {LIBELLE_PRIORITE[t.priorite]} <span className="chiffres text-[var(--encre-faible)]">×{POIDS_PRIORITE[t.priorite]}</span>
                </td>
                <td className={`${TD} chiffres`}>{fr(t.echeance)}</td>
                <td className={`${TD} chiffres`}>{fr(t.termineeLe)}</td>
                <td className={TD}>
                  <Pastille ton={TON_ISSUE[issue]}>{LIBELLE_ISSUE[issue]}</Pastille>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
