import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CourrierDocument } from "@/components/impression/courrier-document";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { identiteEntreprise } from "@/lib/identite";
import { courrierDe } from "@/modules/documents/courriers";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { attenduSur, visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheCourrier } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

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
  const session = await exigerEntreprise();
  const [courrier, identite] = await Promise.all([courrierDe(session.organizationId, id), identiteEntreprise(session.organizationId)]);
  if (!courrier) notFound();
  const visee = ficheCourrier(await titulairesVisas(session.organizationId), courrier);
  if (!(await peut("documents.consulter")) && !(await attenduSur(visee))) notFound();

  const etat = await visasDeFiche(visee);
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/documents/courriers/${courrier.id}`}>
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
