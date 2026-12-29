import type { Metadata } from "next";

import { ASignerParMoi } from "@/components/signatures/a-signer";
import { MaSignature } from "@/components/signatures/ma-signature";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { aSignerPar, signatureGardee } from "@/modules/documents/signatures/donnees";

export const metadata: Metadata = { title: "À signer" };

/** Les documents qui attendent MA signature, et la signature que je garde. */
export default async function PageASigner() {
  const session = await exigerEntreprise();
  const [documents, gardee] = await Promise.all([aSignerPar(session.organizationId, session.userId), signatureGardee(session.organizationId, session.userId)]);
  return (
    <>
      <EnTetePage titre="À signer" sousTitre="Les documents qui attendent votre signature" />
      {documents.length === 0 ? <EtatVide titre="Rien à signer" message="Vous serez prévenu dans la cloche dès qu'un document vous attend." /> : <ASignerParMoi documents={documents} />}
      {gardee && <MaSignature signature={gardee.signature} />}
    </>
  );
}
