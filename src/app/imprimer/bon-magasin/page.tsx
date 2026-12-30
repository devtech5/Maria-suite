import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ApercuA4 } from "@/components/impression/feuille-a4";
import { DocumentBon } from "@/components/magasin/document-bon";
import { LIEN_SECONDAIRE } from "@/components/magasin/listes";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { CIRCUITS_DEPART } from "@/modules/documents/visas/regles";
import { accesMagasin } from "@/modules/magasin/acces";
import { LIBELLE_SENS, estSens } from "@/modules/magasin/regles";

export const metadata: Metadata = { title: "Bon de magasin vierge" };

/** La fiche vierge, pour le site sans réseau. */
export default async function ImprimerBonVierge({ searchParams }: { searchParams: Promise<{ sens?: string }> }) {
  if (!moduleOuvert("magasin")) notFound();
  const { sens: demande } = await searchParams;
  const sens = estSens(demande) ? demande : "entree";
  const autre = sens === "entree" ? "sortie" : "entree";
  const a = await accesMagasin();
  if (!a.utiliser) notFound();
  const identite = await identiteEntreprise(a.org);
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href="/magasin/bons">Bons</BoutonRetour>
        <div className="flex gap-2">
          <Link href={`/imprimer/bon-magasin?sens=${autre}`} className={LIEN_SECONDAIRE}>
            {LIBELLE_SENS[autre]}
          </Link>
          <BoutonImprimer />
        </div>
      </div>
      <ApercuA4>
        <DocumentBon identite={identite} sens={sens} bon={null} site="" autreSite={null} cases={CIRCUITS_DEPART.bon_magasin.map((c) => ({ ...c, visa: null }))} />
      </ApercuA4>
    </main>
  );
}
