import Link from "next/link";

import type { ASigner } from "@/modules/documents/signatures/donnees";
import type { FicheASigner } from "@/modules/documents/visas/attente";
import { TYPES_FICHE } from "@/modules/documents/visas/regles";

const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Africa/Abidjan" });

/** Les documents en attente de ma signature, le plus urgent en tête. */
export function ASignerParMoi({ documents }: { documents: ASigner[] }) {
  return (
    <ul className="space-y-2">
      {documents.map((d) => (
        <li key={d.signataireId} className="flex flex-wrap items-center gap-3 rounded-xl border border-or/60 bg-[var(--surface)] p-4">
          <div className="min-w-0 flex-1 basis-60">
            <p className="truncate text-sm font-semibold">{d.document}</p>
            <p className="mt-0.5 text-xs text-[var(--encre-faible)]">
              <span className="chiffres">{d.reference}</span> · {d.demandeur ? `demandé par ${d.demandeur} · ` : ""}avant le {JOUR.format(d.expireLe)}
            </p>
          </div>
          <Link href={`/a-signer/${d.signataireId}`} className="inline-flex h-cible items-center justify-center rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 max-sm:w-full">
            Lire et signer
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Les fiches de l'application où c'est mon tour, la plus récente en tête. */
export function FichesASigner({ fiches }: { fiches: FicheASigner[] }) {
  return (
    <ul className="space-y-2">
      {fiches.map((f) => (
        <li key={f.lien} className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4">
          <div className="min-w-0 flex-1 basis-60">
            <p className="text-sm font-semibold">
              {TYPES_FICHE[f.type]} <span className="chiffres font-normal text-[var(--encre-faible)]">{f.numero}</span>
            </p>
            <p className="mt-0.5 text-sm text-[var(--encre-douce)]">{f.titre}</p>
            <p className="mt-0.5 text-xs text-[var(--encre-faible)]">Votre case : {f.qualite}</p>
          </div>
          <Link href={f.lien} className="inline-flex h-cible items-center justify-center rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 max-sm:w-full">
            Lire et signer
          </Link>
        </li>
      ))}
    </ul>
  );
}
