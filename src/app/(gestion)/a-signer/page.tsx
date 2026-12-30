import type { Metadata } from "next";

import { ASignerParMoi, FichesASigner } from "@/components/signatures/a-signer";
import { MaSignature } from "@/components/signatures/ma-signature";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { aSignerPar, signatureGardee } from "@/modules/documents/signatures/donnees";
import { cheminMasque } from "@/lib/navigation";
import { fichesASigner } from "@/modules/documents/visas/attente";

export const metadata: Metadata = { title: "À signer" };

/** Les documents qui attendent MA signature, et la signature que je garde. */
export default async function PageASigner() {
  const session = await exigerEntreprise();
  const org = session.organizationId;
  const droits = await droitsActifs();
  const [documents, aViser, gardee] = await Promise.all([
    aSignerPar(org, session.userId),
    droits.has("documents.signature.signer") ? fichesASigner(org, { userId: session.userId, nom: session.nom, droits }) : [],
    signatureGardee(org, session.userId),
  ]);
  // La fiche d'un écran masqué au compte se signe devant qui tient la caisse, pas ici.
  const fiches = aViser.filter((f) => !cheminMasque(f.lien, session.entreesMasquees));
  return (
    <>
      <EnTetePage titre="À signer" sousTitre="Les documents et les fiches qui attendent votre signature" />
      {documents.length + fiches.length === 0 && <EtatVide titre="Rien à signer" message="Vous serez prévenu dans la cloche dès qu'un document vous attend." />}
      <div className="space-y-2">
        {documents.length > 0 && <ASignerParMoi documents={documents} />}
        {fiches.length > 0 && <FichesASigner fiches={fiches} />}
      </div>
      {gardee && <MaSignature signature={gardee.signature} />}
    </>
  );
}
