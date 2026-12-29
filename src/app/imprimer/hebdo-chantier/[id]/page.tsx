import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DocumentHebdo } from "@/components/technicien/documents";
import { PageImpression } from "@/components/technicien/impression";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheHebdo } from "@/modules/documents/visas/fiches";
import { accesChantier } from "@/modules/projets/journal-acces";
import { hebdosDuProjet } from "@/modules/technicien/requetes";

export const metadata: Metadata = { title: "Rapport hebdomadaire de chantier" };

export default async function DocumentHebdoImprime({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ semaine?: string }> }) {
  if (!moduleOuvert("projet")) notFound();
  const { id } = await params;
  const a = await accesChantier(id);
  if (!a || !a.voir) notFound();
  const org = a.session.organizationId;
  const { semaine } = await searchParams;
  const fiche = (await hebdosDuProjet(org, id)).find((r) => r.semaine === semaine);
  // Un brouillon ne s'imprime pas : ses chiffres bougent encore.
  if (!fiche || fiche.statut === "brouillon") notFound();
  const [identite, etat] = await Promise.all([identiteEntreprise(org), visasDeFiche(ficheHebdo(a.projet, fiche, a.session.userId, a.valider))]);
  return (
    <PageImpression retour={`/projets/${id}/hebdo?semaine=${fiche.semaine}`} libelle="Rapport" etat={etat}>
      <DocumentHebdo identite={identite} projet={a.projet} rapport={fiche} cases={etat.cases} />
    </PageImpression>
  );
}
