import Link from "next/link";

import { fmt, fmtTauxBp } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { dqeDe } from "@/modules/projets/dqe";
import { nomTaxe } from "@/lib/pays";

/** Le DQE sur la fiche du projet : totaux par lot et lien vers l'écran complet. */
export async function SectionDqe({ organizationId, projetId, gerer }: { organizationId: string; projetId: string; gerer: boolean }) {
  const dqe = await dqeDe(organizationId, projetId);
  if (dqe.postes.length === 0 && !gerer) return null;
  return (
    <section className="mb-6">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">DQE — devis quantitatif et estimatif ({dqe.postes.length} poste{dqe.postes.length > 1 ? "s" : ""})</h2>
        <Link href={`/projets/${projetId}/dqe`} className="text-sm font-semibold text-marque-600 hover:underline">
          {dqe.postes.length === 0 ? "+ Établir le DQE" : "Ouvrir le DQE →"}
        </Link>
      </div>
      {dqe.postes.length === 0 ? (
        <p className="text-sm text-[var(--encre-faible)]">Aucun poste : composez le DQE depuis la bibliothèque d&apos;ouvrages ou collez-le depuis Excel.</p>
      ) : (
        <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-xl border border-[var(--filet)] bg-[var(--surface)]">
          {dqe.lots.map((l) => (
            <li key={l.lot} className="flex items-center gap-3 px-4 py-2 text-sm">
              <span className="chiffres w-6 shrink-0 text-[var(--encre-faible)]">{l.numero}</span>
              <span className="min-w-0 flex-1">{l.libelle}</span>
              <span className="chiffres font-medium">{fmt(l.montant)} {symboleCourt()}</span>
            </li>
          ))}
          <li className="flex items-center gap-3 bg-[var(--surface-creuse)] px-4 py-2 text-sm font-semibold">
            <span className="min-w-0 flex-1">
              Total HT · {nomTaxe()} {fmtTauxBp(dqe.tauxTvaBp)} · TTC {fmt(dqe.totalTtc)} {symboleCourt()}
            </span>
            <span className="chiffres">{fmt(dqe.totalHt)} {symboleCourt()}</span>
          </li>
        </ul>
      )}
    </section>
  );
}
