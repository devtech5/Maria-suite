import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EcranSignature } from "@/components/signatures/ecran-signature";
import { EtatVide } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { seuilSignature } from "@/modules/documents/signatures/donnees";

export const metadata: Metadata = { title: "Signer un document" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Signature par un collaborateur, depuis son compte. La place d'un autre est introuvable. */
export default async function PageSignerInterne({ params }: PageProps<"/a-signer/[id]">) {
  const { id } = await params;
  const session = await exigerEntreprise();
  if (!(await peut("documents.signature.signer"))) return <AccesRefuse droit="documents.signature.signer" />;
  const seuil = UUID.test(id) ? await seuilSignature({ par: "compte", organizationId: session.organizationId, userId: session.userId, signataireId: id }) : null;
  return (
    <>
      <Link href="/a-signer" className="mb-4 inline-block text-sm text-[var(--encre-douce)] hover:underline">
        ← À signer
      </Link>
      {seuil ? <EcranSignature cle={{ signataireId: id }} seuil={seuil} /> : <EtatVide titre="Document introuvable" message="Il n'attend pas votre signature." />}
    </>
  );
}
