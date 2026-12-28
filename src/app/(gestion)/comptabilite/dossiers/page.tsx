import type { Metadata } from "next";
import Link from "next/link";

import { EnTetePage, Pastille, type TonPastille } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { fmtDateIso } from "@/lib/format";
import { listerDossiers } from "@/modules/comptabilite/dossier";
import type { SituationDossier } from "@/modules/comptabilite/dossier-regles";
import { libelleMois } from "@/modules/paie/calcul";

export const metadata: Metadata = { title: "Dossiers mensuels de la direction" };

const SITUATION: Record<SituationDossier, { libelle: string; ton: TonPastille }> = {
  transmis: { libelle: "Transmis", ton: "valide" },
  en_cours: { libelle: "Mois en cours", ton: "neutre" },
  a_transmettre: { libelle: "À transmettre", ton: "alerte" },
  en_retard: { libelle: "Non transmis", ton: "danger" },
};

/** Un dossier par mois : aucun mois sans rapport financier. */
export default async function PageDossiers() {
  const session = await exigerEntreprise();
  const dossiers = await listerDossiers(session.organizationId, new Date().toISOString().slice(0, 10));
  return (
    <>
      <EnTetePage titre="Dossiers mensuels" sousTitre="Huit états et la note du comptable, remis chaque mois à la direction" />
      <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
        {dossiers.map((d) => {
          const s = SITUATION[d.situation];
          return (
            <li key={d.mois}>
              <Link href={`/comptabilite/dossiers/${d.mois}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-3 hover:bg-[var(--surface-creuse)]">
                <span className="min-w-0 flex-1 basis-60">
                  <span className="block text-sm font-semibold first-letter:uppercase">{libelleMois(d.mois)}</span>
                  <span className="block text-xs text-[var(--encre-faible)]">
                    {d.transmisLe
                      ? `Transmis le ${fmtDateIso(d.transmisLe.toISOString().slice(0, 10))}${d.transmisPar ? ` par ${d.transmisPar}` : ""}`
                      : `À remettre avant le ${fmtDateIso(d.echeance)}`}
                  </span>
                </span>
                <Pastille ton={s.ton}>{s.libelle}</Pastille>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
