import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { DocumentAttestationTravail } from "@/components/personnes/document-attestation-travail";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { attestationAImprimer } from "@/modules/personnes/attestations-donnees";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { attenduSur, visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheAttestation } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

export const metadata: Metadata = { title: "Attestation de travail" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** L'attestation de travail imprimable : mêmes droits que son registre (`/rh/attestations`). */
export default async function AttestationImprimee({ params }: { params: Promise<{ id: string }> }) {
  if (!moduleOuvert("personnes")) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const droits = await droitsActifs();
  const attestation = await attestationAImprimer(session.organizationId, id);
  if (!attestation) notFound();
  const visee = ficheAttestation(await titulairesVisas(session.organizationId), attestation);
  if (!droits.has("personnes.dossier.consulter") && !droits.has("personnes.dossier.gerer") && !(await attenduSur(visee))) return <AccesRefuse droit="personnes.dossier.consulter" />;
  const identite = await identiteEntreprise(session.organizationId);

  const etat = await visasDeFiche(visee);
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href="/rh/attestations">Attestations</BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        <BarreVisas etat={etat} />
      </div>
      <ApercuA4>
        <DocumentAttestationTravail identite={identite} attestation={attestation} cases={etat.cases} />
      </ApercuA4>
    </main>
  );
}
