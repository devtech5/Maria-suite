import Link from "next/link";

import { fmt, fmtDateIso } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { finAmortissement } from "@/modules/comptabilite/amortissements-regles";
import { planDeActif } from "@/modules/comptabilite/cessions";
import { prixConseille, valeurNetteAuJour } from "@/modules/comptabilite/cessions-regles";

/** Sur la fiche d'un véhicule ou d'un ordinateur : ce qu'il vaut encore. Réservé à qui lit la comptabilité. */
export async function ValeurBien({ organizationId, actifId }: { organizationId: string; actifId: string }) {
  const plan = await planDeActif(organizationId, actifId);
  const jour = new Date().toISOString().slice(0, 10);
  return (
    <section className="mb-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-base font-semibold">Usure et valeur de revente</h2>
        <Link href="/comptabilite/immobilisations" className="text-sm font-semibold underline-offset-2 hover:underline">
          Ouvrir les immobilisations
        </Link>
      </div>
      <div className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 text-sm">
        {!plan ? (
          <p className="text-[var(--encre-douce)]">Pas encore de plan d&apos;amortissement pour ce bien.</p>
        ) : plan.sortieLe ? (
          <p className="text-[var(--encre-douce)]">Sorti du parc le {fmtDateIso(plan.sortieLe)}.</p>
        ) : (
          <dl className="chiffres grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Prix d'achat", `${fmt(plan.valeur)} ${symboleCourt()}`],
              ["Amorti le", fmtDateIso(finAmortissement(plan))],
              ["Valeur restante", `${fmt(valeurNetteAuJour(plan, jour))} ${symboleCourt()}`],
              ["Prix conseillé, bon état", `${fmt(prixConseille(plan, jour, "bon"))} ${symboleCourt()}`],
            ].map(([l, v]) => (
              <div key={l}>
                <dt className="text-xs text-[var(--encre-faible)]">{l}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}
