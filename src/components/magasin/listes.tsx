import Link from "next/link";

import { EtatVide, Pastille, type TonPastille } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { LIBELLE_SENS, LIBELLE_STATUT, NATURES, type EtatStock, type Sens, type StatutBon } from "@/modules/magasin/regles";
import type { BonVu } from "@/modules/magasin/requetes";

export const TON_STATUT: Record<StatutBon, TonPastille> = { a_accepter: "alerte", accepte: "valide", refuse: "danger", annule: "neutre" };
export const TON_STOCK: Record<EtatStock, TonPastille> = { ok: "valide", alerte: "alerte", vide: "danger", negatif: "danger" };

export const LIEN_PRINCIPAL = "h-cible inline-flex items-center justify-center rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white hover:bg-marque-700";
export const LIEN_SECONDAIRE = "h-cible inline-flex items-center justify-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]";

/** Les deux boutons du magasinier, en tête de chaque écran où ils servent. */
export function BoutonsBon({ site }: { site?: string }) {
  const suite = site ? `&site=${site}` : "";
  return (
    <>
      <Link href={`/magasin/bons/nouveau?sens=entree${suite}`} className={LIEN_PRINCIPAL}>
        Bon d&apos;entrée
      </Link>
      <Link href={`/magasin/bons/nouveau?sens=sortie${suite}`} className={LIEN_PRINCIPAL}>
        Bon de sortie
      </Link>
    </>
  );
}

/** Le sens se lit au mot et à la flèche, jamais à la seule couleur. */
export function MarqueSens({ sens }: { sens: Sens }) {
  return (
    <span
      aria-label={LIBELLE_SENS[sens]}
      title={LIBELLE_SENS[sens]}
      className={`grid size-9 shrink-0 place-items-center rounded-xl text-base font-bold ${sens === "entree" ? "bg-valide-50 text-valide-600" : "bg-alerte-50 text-alerte-600"}`}
    >
      {sens === "entree" ? "↓" : "↑"}
    </span>
  );
}

export function ListeBons({ bons, sites, vide }: { bons: readonly BonVu[]; sites: ReadonlyMap<string, string>; vide: string }) {
  if (bons.length === 0) return <EtatVide titre="Aucun bon" message={vide} />;
  return (
    <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
      {bons.map((b) => (
        <li key={b.id}>
          <Link href={`/magasin/bons/${b.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-[var(--surface-creuse)]">
            <MarqueSens sens={b.sens} />
            <span className="min-w-0 flex-1 basis-60">
              <span className="block text-sm font-semibold">
                <span className="chiffres">{b.numero}</span> · {NATURES[b.nature].libelle}
              </span>
              <span className="block text-xs text-[var(--encre-douce)]">
                {[sites.get(b.siteId), fmtDateIso(b.jour), b.tiersNom, `${b.lignes.length} article${b.lignes.length > 1 ? "s" : ""}`].filter(Boolean).join(" · ")}
              </span>
            </span>
            <Pastille ton={TON_STATUT[b.statut]}>{LIBELLE_STATUT[b.statut]}</Pastille>
          </Link>
        </li>
      ))}
    </ul>
  );
}
