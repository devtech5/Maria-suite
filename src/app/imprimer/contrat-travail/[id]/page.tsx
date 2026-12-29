import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { DocumentContratTravail } from "@/components/personnes/document-contrat-travail";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { contratAImprimer } from "@/modules/personnes/contrats-donnees";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { attenduSur, visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheContrat } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

export const metadata: Metadata = { title: "Contrat de travail" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Le contrat de travail imprimable : mêmes droits que son registre (`/rh/contrats`). */
export default async function ContratImprime({ params }: { params: Promise<{ id: string }> }) {
  if (!moduleOuvert("personnes")) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const droits = await droitsActifs();
  const contrat = await contratAImprimer(session.organizationId, id);
  if (!contrat) notFound();
  const visee = ficheContrat(await titulairesVisas(session.organizationId), contrat);
  if (!droits.has("personnes.dossier.consulter") && !droits.has("personnes.dossier.gerer") && !(await attenduSur(visee))) return <AccesRefuse droit="personnes.dossier.consulter" />;
  const identite = await identiteEntreprise(session.organizationId);

  const etat = await visasDeFiche(visee);
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href="/rh/contrats">Contrats</BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        <BarreVisas etat={etat} />
      </div>
      <ApercuA4>
        <DocumentContratTravail identite={identite} contrat={contrat} cases={etat.cases} />
      </ApercuA4>
    </main>
  );
}
