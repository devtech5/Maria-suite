import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FormulaireCourrier } from "@/components/courriers/formulaire-courrier";
import { EnTetePage } from "@/components/ui/primitives";
import { identiteEntreprise } from "@/lib/identite";
import { accesCourriers, courrierLisible } from "@/modules/courriers/acces";
import { courrierDImputation } from "@/modules/courriers/donnees";
import { objetReponse, peutTraiter } from "@/modules/courriers/regles";
import { brouillonCourrier } from "@/modules/documents/courriers";

export const metadata: Metadata = { title: "Nouveau courrier" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Saisie d'un courrier. `?reponse=<imputation>` : il répond à celui que mon département a reçu. */
export default async function PageNouveauCourrier({ searchParams }: { searchParams: Promise<{ reponse?: string | string[] }> }) {
  const { reponse } = await searchParams;
  const { session, acteur } = await accesCourriers();
  const org = session.organizationId;
  const [initial, identite] = await Promise.all([brouillonCourrier(org, session.userId), identiteEntreprise(org)]);

  let origine: { id: string; numero: string } | null = null;
  if (typeof reponse === "string") {
    const id = UUID.test(reponse) ? await courrierDImputation(org, reponse) : null;
    const l = id ? await courrierLisible(id) : null;
    const imputation = l?.fiche.imputations.find((i) => i.id === reponse);
    if (!l || !imputation || !peutTraiter(acteur, l.vu, imputation)) notFound();
    origine = l.fiche.courrier;
    Object.assign(initial, { destinataire: l.fiche.auteur, objet: objetReponse(l.fiche.courrier.objet), confidentiel: l.fiche.courrier.confidentiel });
  }

  return (
    <>
      <EnTetePage
        titre={origine ? `Répondre au ${origine.numero}` : "Nouveau courrier"}
        sousTitre={origine ? "Enregistrez, faites signer si besoin, puis remettez la réponse depuis sa fiche" : "Le numéro s'attribue à l'enregistrement"}
      />
      <FormulaireCourrier initial={initial} identite={identite} enReponseA={origine?.id} />
    </>
  );
}
