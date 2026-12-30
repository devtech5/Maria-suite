import type { Metadata } from "next";
import Link from "next/link";

import { ChoixExercice } from "@/components/budgets/apparence";
import { RattacherDepense } from "@/components/budgets/gestes";
import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { fmt, fmtDateIso } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { accesBudgets } from "@/modules/budgets/acces";
import { departements } from "@/modules/budgets/budgets";
import { depensesDepartements } from "@/modules/budgets/depenses";
import { SOURCES_DEPENSE, exerciceChoisi, exercicesProposes } from "@/modules/budgets/regles";

export const metadata: Metadata = { title: "Dépenses par département" };

const LIMITE = 200;
const classeFiltre = (actif: boolean) => `shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${actif ? "bg-marque-600 text-white" : "border border-[var(--filet)] hover:bg-[var(--surface-creuse)]"}`;

/**
 * Une dépense revient au département de qui l'a demandée. La comptabilité
 * corrige ici : le loyer saisi par la comptable n'est pas à la Comptabilité,
 * et une facture fournisseur ne dit pas pour qui elle est.
 */
export default async function PageDepensesDepartements({ searchParams }: PageProps<"/budgets/depenses">) {
  const { session, acteur } = await accesBudgets();
  if (!acteur.comptabilite) return <AccesRefuse droit="budgets.comptabilite.valider" />;
  const params = await searchParams;
  const aujourdhui = new Date().toISOString().slice(0, 10);
  // Ici on classe ce qui est déjà dépensé : l'année en cours d'abord, jamais la suivante.
  const exercice = exerciceChoisi(params.exercice ?? aujourdhui.slice(0, 4), aujourdhui);
  const toutes = params.etat === "toutes";
  const [depenses, services] = await Promise.all([
    depensesDepartements(session.organizationId, exercice, { ...(toutes ? {} : { serviceId: null }), limite: LIMITE }),
    departements(session.organizationId),
  ]);
  const lien = (annee: number, etat: string) => `/budgets/depenses?exercice=${annee}&etat=${etat}`;
  const etat = toutes ? "toutes" : "a_rattacher";

  return (
    <>
      <EnTetePage titre="Dépenses par département" sousTitre="Une dépense va au département de qui l'a demandée. Corrigez ici le département ou le poste." />
      <ChoixExercice annees={exercicesProposes(aujourdhui).slice(0, 2)} courante={exercice} lien={(a) => lien(a, etat)} />
      <div className="mb-4 flex gap-2">
        <Link href={lien(exercice, "a_rattacher")} className={classeFiltre(!toutes)}>
          À rattacher
        </Link>
        <Link href={lien(exercice, "toutes")} className={classeFiltre(toutes)}>
          Toutes
        </Link>
      </div>
      {depenses.length === 0 ? (
        <EtatVide titre={toutes ? `Aucune dépense en ${exercice}` : "Rien à rattacher"} message={toutes ? "Les bons décaissés, dépenses payées, avances justifiées et factures fournisseurs hors chantier apparaissent ici." : "Chaque dépense a son département."} />
      ) : (
        <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
          {depenses.map((d) => (
            <li key={`${d.source}-${d.id}`} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-4 py-3">
              <div className="min-w-0 flex-1 basis-60">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="chiffres font-semibold">{d.piece}</span>
                  <Pastille>{SOURCES_DEPENSE[d.source]}</Pastille>
                </p>
                <p className="mt-0.5 text-sm text-[var(--encre-douce)]">{d.libelle}</p>
                <p className="chiffres mt-1 text-sm">
                  <strong>{fmt(d.montant)} {symboleCourt()}</strong> <span className="text-[var(--encre-faible)]">· {fmtDateIso(d.jour)}</span>
                </p>
              </div>
              <div className="w-full sm:w-auto">
                <RattacherDepense source={d.source} sourceId={d.id} exercice={exercice} serviceId={d.serviceId} poste={d.poste} corrigee={d.corrigee} departements={services} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {depenses.length === LIMITE && <p className="mt-2 text-xs text-[var(--encre-faible)]">Les {LIMITE} plus récentes sont affichées.</p>}
    </>
  );
}
