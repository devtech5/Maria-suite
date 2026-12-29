import type { Metadata } from "next";

import { FormulaireCourrier } from "@/components/courriers/formulaire-courrier";
import { EnTetePage } from "@/components/ui/primitives";
import { identiteEntreprise } from "@/lib/identite";
import { accesCourriers } from "@/modules/courriers/acces";
import { brouillonCourrier } from "@/modules/documents/courriers";

export const metadata: Metadata = { title: "Importer un courrier" };

export default async function PageImporterCourrier() {
  const { session } = await accesCourriers();
  const [initial, identite] = await Promise.all([brouillonCourrier(session.organizationId, session.userId), identiteEntreprise(session.organizationId)]);
  return (
    <>
      <EnTetePage titre="Importer un courrier" sousTitre="Une photo, un Word ou un PDF : le contenu passe sur le papier à en-tête" />
      <FormulaireCourrier importer initial={initial} identite={identite} />
    </>
  );
}
