import Link from "next/link";

import { Pastille, type TonPastille } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import type { LigneCourriers } from "@/modules/courriers/donnees";
import { enRetard, LIBELLE_IMPUTATION, PRIORITES, resumeSuivi, type StatutImputation } from "@/modules/courriers/regles";
import { lignesDe } from "@/modules/documents/courriers-calcul";

export const TON_IMPUTATION: Record<StatutImputation, TonPastille> = { impute: "alerte", recu: "marque", traite: "valide" };

/** Les courriers, une ligne chacun. `recus` : l'état affiché est celui de MON département, pas l'ensemble. */
export function ListeCourriers({ liste, aujourdhui, avecAuteur = false, recus = false }: { liste: LigneCourriers[]; aujourdhui: string; avecAuteur?: boolean; recus?: boolean }) {
  return (
    <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
      {liste.map((c) => {
        const suivi = resumeSuivi(c.imputations, c.envoye, c.remisEnReponse, c.statut, c.aCorriger);
        const pour = lignesDe(c.destinataire)[0]?.replace(/^à\s+/i, "");
        const retard = c.imputations.some((i) => enRetard(i, aujourdhui));
        const priorite = c.imputations.find((i) => i.priorite === "urgente")?.priorite ?? c.imputations.find((i) => i.priorite === "haute")?.priorite;
        return (
          <li key={c.id}>
            <Link href={`/courriers/${c.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 hover:bg-[var(--surface-creuse)]">
              <span className="min-w-0 flex-1 basis-60">
                <span className="block font-semibold">{c.objet}</span>
                <span className="block text-sm text-[var(--encre-douce)]">
                  <span className="chiffres">
                    {c.numero} · {fmtDateIso(c.dateCourrier)}
                  </span>
                  {avecAuteur && ` · de ${c.auteur ?? "Compte supprimé"}`}
                  {pour && !recus && ` · à ${pour}`}
                </span>
                {c.imputations.length > 0 && (
                  <span className="block text-xs text-[var(--encre-faible)]">
                    {recus ? "Pour " : "Imputé à "}
                    {c.imputations.map((i) => i.departement).join(", ")}
                    {recus && c.imputations[0].delaiReponse && ` · réponse attendue le ${fmtDateIso(c.imputations[0].delaiReponse)}`}
                  </span>
                )}
              </span>
              <span className="flex flex-wrap items-center gap-1.5">
                {c.confidentiel && <Pastille>Confidentiel</Pastille>}
                {retard ? <Pastille ton="danger">En retard</Pastille> : priorite && suivi.libelle !== "Traité" && <Pastille ton={priorite === "urgente" ? "danger" : "alerte"}>{PRIORITES[priorite]}</Pastille>}
                {recus ? c.imputations.map((i) => <Pastille key={i.id} ton={TON_IMPUTATION[i.statut]}>{LIBELLE_IMPUTATION[i.statut]}</Pastille>) : <Pastille ton={suivi.ton}>{suivi.libelle}</Pastille>}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Recherche par l'adresse de la page : elle se partage et résiste au rechargement. */
export function RechercheCourriers({ valeur }: { valeur: string }) {
  return (
    <form role="search" className="mb-4">
      <input type="search" name="q" defaultValue={valeur} maxLength={100} placeholder="Numéro, objet, destinataire…" aria-label="Rechercher un courrier" className="h-cible w-full max-w-md rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm outline-none focus:border-marque-500" />
    </form>
  );
}

export const BoutonsNouveau = () => (
  <div className="flex flex-wrap gap-2">
    <Link href="/courriers/importer" className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
      Importer un courrier
    </Link>
    <Link href="/courriers/nouveau" className="h-cible inline-flex items-center rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white hover:bg-marque-700">
      Écrire un courrier
    </Link>
  </div>
);
