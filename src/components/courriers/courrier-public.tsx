import "server-only";

import { CourrierDocument } from "@/components/impression/courrier-document";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { identiteEntreprise } from "@/lib/identite";
import { courrierDe } from "@/modules/documents/courriers";
import { etatVisas } from "@/modules/documents/visas/donnees";
import { ficheCourrier } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

const PERSONNE = { userId: "", nom: "", droits: new Set<never>() };

/** Le courrier ouvert par le lien envoyé à son destinataire, avec sa signature si elle est posée. */
export async function CourrierPublic({ organizationId, courrierId }: { organizationId: string; courrierId: string }) {
  const courrier = await courrierDe(organizationId, courrierId);
  if (!courrier || courrier.statut !== "valide") return null;
  const [identite, titulaires] = await Promise.all([identiteEntreprise(organizationId), titulairesVisas(organizationId)]);
  const { cases } = await etatVisas(organizationId, PERSONNE, ficheCourrier(titulaires, courrier));
  return (
    <ApercuA4>
      <CourrierDocument courrier={courrier} identite={identite} cases={cases} />
    </ApercuA4>
  );
}
