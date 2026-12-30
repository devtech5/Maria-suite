import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { CourrierDocument } from "@/components/impression/courrier-document";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { identiteEntreprise } from "@/lib/identite";
import { courrierLisible } from "@/modules/courriers/acces";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { visasDeFiche } from "@/modules/documents/visas/ecran";

export const metadata: Metadata = { title: "Courrier" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Courrier officiel au format A4, prêt à imprimer ou à enregistrer en PDF.
 *
 * Hors de la coque de gestion : la feuille sort seule, sans menu ni bouton.
 */
export default async function ImpressionCourrier({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const l = await courrierLisible(id);
  if (!l) notFound();
  const courrier = l.fiche.courrier;
  // La fiche dit où en est l'examen ; la feuille ne sort qu'une fois validée.
  if (courrier.statut !== "valide") redirect(`/courriers/${id}`);
  const [identite, etat] = await Promise.all([identiteEntreprise(l.org), visasDeFiche(l.visee)]);
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/courriers/${courrier.id}`}>
          {courrier.numero}
        </BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        <BarreVisas etat={etat} />
      </div>
      <ApercuA4>
        <CourrierDocument courrier={courrier} identite={identite} cases={etat.cases} />
      </ApercuA4>
    </main>
  );
}
