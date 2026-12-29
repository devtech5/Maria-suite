import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DocumentDossier } from "@/components/comptabilite/document-dossier";
import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { dossierMensuel } from "@/modules/comptabilite/dossier";
import { moisValide } from "@/modules/comptabilite/dossier-regles";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheDossierMensuel } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

export const metadata: Metadata = { title: "Dossier financier mensuel" };

/** Le dossier mensuel de la direction, prêt à imprimer. */
export default async function DossierImprime({ params }: { params: Promise<{ mois: string }> }) {
  if (!moduleOuvert("comptabilite")) notFound();
  const { mois } = await params;
  const aujourdhui = new Date().toISOString().slice(0, 10);
  if (!moisValide(mois) || mois > aujourdhui.slice(0, 7)) notFound();
  const session = await exigerEntreprise();
  const droits = await droitsActifs();
  if (!droits.has("comptabilite.ecriture.consulter")) return <AccesRefuse droit="comptabilite.ecriture.consulter" />;
  const [dossier, identite] = await Promise.all([dossierMensuel(session.organizationId, mois, aujourdhui), identiteEntreprise(session.organizationId)]);
  const etat = await visasDeFiche(ficheDossierMensuel(await titulairesVisas(session.organizationId), dossier));
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[297mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/comptabilite/dossiers/${mois}`}>Dossier</BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        <BarreVisas etat={etat} />
      </div>
      <ApercuA4>
        <DocumentDossier identite={identite} dossier={dossier} droits={droits} cases={etat.cases} />
      </ApercuA4>
    </main>
  );
}
