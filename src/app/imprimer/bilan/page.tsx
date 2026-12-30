import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DocumentBilan } from "@/components/bilan/document-bilan";
import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { sessionBilan } from "@/modules/bilan/acces";
import { bilanGeneral } from "@/modules/bilan/bilan";
import { lireChoix } from "@/modules/bilan/regles";
import { jourLocal } from "@/modules/presences/calcul";

export const metadata: Metadata = { title: "Bilan général" };

/** Le bilan général sur papier à en-tête, pour la réunion des associés. */
export default async function BilanImprime({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!moduleOuvert("bilan")) notFound();
  const { session, consulter } = await sessionBilan();
  if (!consulter) return <AccesRefuse droit="bilan.consulter" />;
  const aujourdhui = jourLocal(new Date());
  const c = lireChoix(await searchParams, aujourdhui);
  const [bilan, identite] = await Promise.all([bilanGeneral(session.organizationId, c.exercice, c.decoupage, c.repere, aujourdhui), identiteEntreprise(session.organizationId)]);
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/bilan?exercice=${c.exercice}&periode=${c.decoupage}&repere=${c.repere}`}>Bilan</BoutonRetour>
        <BoutonImprimer />
      </div>
      <ApercuA4>
        <DocumentBilan identite={identite} bilan={bilan} etabliLe={aujourdhui} />
      </ApercuA4>
    </main>
  );
}
