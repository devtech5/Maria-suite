import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DocumentSuivi } from "@/components/consultants/document-suivi";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesConsultants } from "@/modules/consultants/acces";
import { cabinetPour } from "@/modules/consultants/requetes";
import { jourLocal } from "@/modules/presences/calcul";

export const metadata: Metadata = { title: "Suivi du cabinet consultant" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function SuiviImprime({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!moduleOuvert("consultants") || !UUID.test(id)) notFound();
  const { session, acteur } = await accesConsultants();
  const [fiche, identite] = await Promise.all([cabinetPour(session.organizationId, acteur, id), identiteEntreprise(session.organizationId)]);
  if (!fiche) notFound();
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/consultants/${id}`}>Cabinet</BoutonRetour>
        <BoutonImprimer />
      </div>
      <ApercuA4>
        <DocumentSuivi identite={identite} fiche={fiche} aujourdhui={jourLocal(new Date())} />
      </ApercuA4>
    </main>
  );
}
