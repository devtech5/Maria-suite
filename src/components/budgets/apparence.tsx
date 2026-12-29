import Link from "next/link";

import { Pastille, type TonPastille } from "@/components/ui/primitives";
import { STATUTS_BUDGET, etatConsommation, tauxConsomme, type EtatConsommation, type StatutBudget } from "@/modules/budgets/regles";

const TON_STATUT: Record<StatutBudget, TonPastille> = { brouillon: "neutre", soumis: "alerte", valide_direction: "alerte", valide: "valide", a_corriger: "danger", rejete: "danger" };

export function StatutDuBudget({ statut }: { statut: StatutBudget }) {
  return <Pastille ton={TON_STATUT[statut]}>{STATUTS_BUDGET[statut]}</Pastille>;
}

const BARRE: Record<EtatConsommation, string> = { normal: "bg-valide-600", alerte: "bg-or", depasse: "bg-danger-600" };

/** Part du prévu déjà dépensée : la barre s'arrête à 100, le chiffre non. */
export function Consommation({ prevu, realise }: { prevu: number; realise: number }) {
  const taux = tauxConsomme(prevu, realise);
  return (
    <span className="flex min-w-28 items-center gap-2">
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-creuse)]" aria-hidden>
        <span className={`block h-full rounded-full ${BARRE[etatConsommation(prevu, realise)]}`} style={{ width: `${Math.min(100, taux ?? (realise > 0 ? 100 : 0))}%` }} />
      </span>
      <span className="chiffres w-14 text-right text-xs font-semibold">{taux === null ? (realise > 0 ? "Non prévu" : "—") : `${taux} %`}</span>
    </span>
  );
}

export function ChoixExercice({ annees, courante, lien }: { annees: number[]; courante: number; lien: (annee: number) => string }) {
  return (
    <nav aria-label="Exercice" className="mb-4 flex gap-2 print:hidden">
      {annees.map((a) => (
        <Link
          key={a}
          href={lien(a)}
          aria-current={a === courante ? "page" : undefined}
          className={`chiffres rounded-full px-3 py-1.5 text-xs font-semibold ${a === courante ? "bg-marque-600 text-white" : "border border-[var(--filet)] hover:bg-[var(--surface-creuse)]"}`}
        >
          {a}
        </Link>
      ))}
    </nav>
  );
}
