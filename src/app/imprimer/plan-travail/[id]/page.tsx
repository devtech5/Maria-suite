import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DocumentPlan } from "@/components/technicien/documents";
import { PageImpression } from "@/components/technicien/impression";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { fichePlanTravail } from "@/modules/documents/visas/fiches";
import { accesChantier } from "@/modules/projets/journal-acces";
import { planDe } from "@/modules/technicien/requetes";

export const metadata: Metadata = { title: "Plan de travail" };

export default async function DocumentPlanImprime({ params }: { params: Promise<{ id: string }> }) {
  if (!moduleOuvert("projet")) notFound();
  const { id } = await params;
  const a = await accesChantier(id);
  if (!a || !a.voir) notFound();
  const org = a.session.organizationId;
  const fiche = await planDe(org, id);
  if (!fiche) notFound();
  const [identite, etat] = await Promise.all([identiteEntreprise(org), visasDeFiche(fichePlanTravail(a.projet, fiche, a.session.userId, a.valider))]);
  return (
    <PageImpression retour={`/projets/${id}/preparation`} libelle="Préparation" etat={etat}>
      <DocumentPlan identite={identite} projet={a.projet} plan={fiche} cases={etat.cases} />
    </PageImpression>
  );
}
