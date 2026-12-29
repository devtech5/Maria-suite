import Link from "next/link";

import { TYPES_REGISTRE, type DocumentSigne, type SignatureRegistre } from "@/modules/documents/visas/registre";

const MOMENT = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Abidjan" });

/** « pour ordre de… », « recueillie par… » : ce qui nuance une signature. */
export const precisionSignature = (s: SignatureRegistre): string =>
  [s.qualite, s.pourOrdre && `pour ordre de ${s.pourOrdre}`, s.recueilliePar && `recueillie par ${s.recueilliePar}`, s.retireeLe && `retirée : ${s.motifRetrait}`].filter(Boolean).join(", ");

/** Un document par ligne, avec ceux qui l'ont signé. */
export function ListeSignes({ documents }: { documents: DocumentSigne[] }) {
  return (
    <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
      {documents.map((d) => (
        <li key={d.cle} className="grid gap-x-6 gap-y-2 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[var(--encre-faible)]">{TYPES_REGISTRE[d.type]}</p>
            <Link href={d.lien} className="font-semibold hover:underline">
              <span className="chiffres">{d.numero}</span>
            </Link>
            <p className="text-sm text-[var(--encre-douce)]">{d.titre}</p>
          </div>
          <ul className="space-y-1.5 text-sm">
            {d.signatures.map((s) => (
              <li key={s.id} className={s.retireeLe ? "text-[var(--encre-faible)] line-through" : undefined}>
                <span className="font-medium">{s.nom}</span> <span className="chiffres text-xs text-[var(--encre-faible)]">{MOMENT.format(s.signeLe)}</span>
                <span className="block text-xs text-[var(--encre-faible)]">{precisionSignature(s)}</span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
