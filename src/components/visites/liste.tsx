import Link from "next/link";

import { Pastille, type TonPastille } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import type { LigneVisite } from "@/modules/projets/visites";
import { AVIS_VISITE, LIBELLE_MODELE, LIBELLE_STATUT_VISITE, type StatutVisite } from "@/modules/projets/visites-regles";

export const TON_VISITE: Record<StatutVisite, TonPastille> = { brouillon: "neutre", transmis: "marque", a_corriger: "alerte", valide: "valide" };

export function ListeVisites({ visites }: { visites: LigneVisite[] }) {
  return (
    <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
      {visites.map((v) => (
        <li key={v.id}>
          <Link href={`/projets/visites/${v.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-[var(--surface-creuse)]">
            <span className="min-w-0 flex-1 basis-60">
              <span className="block font-semibold">{v.site}</span>
              <span className="block text-sm text-[var(--encre-douce)]">
                {[v.lieu, fmtDateIso(v.jour), v.redacteur].filter(Boolean).join(" · ")}
              </span>
              <span className="block text-xs text-[var(--encre-faible)]">
                {[v.numero, LIBELLE_MODELE[v.modele], `${v.photos} photo${v.photos > 1 ? "s" : ""}`, v.avis && `Avis : ${AVIS_VISITE[v.avis].toLowerCase()}`].filter(Boolean).join(" · ")}
              </span>
            </span>
            <Pastille ton={TON_VISITE[v.statut]}>{LIBELLE_STATUT_VISITE[v.statut]}</Pastille>
          </Link>
        </li>
      ))}
    </ul>
  );
}
