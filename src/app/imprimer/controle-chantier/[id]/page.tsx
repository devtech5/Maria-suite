import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DocumentControle } from "@/components/technicien/documents";
import { PageImpression } from "@/components/technicien/impression";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheControle } from "@/modules/documents/visas/fiches";
import { accesChantier } from "@/modules/projets/journal-acces";
import { controlesDuProjet } from "@/modules/technicien/requetes";

export const metadata: Metadata = { title: "Contrôle de chantier" };

export default async function DocumentControleImprime({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ controle?: string }> }) {
  if (!moduleOuvert("projet")) notFound();
  const { id } = await params;
  const a = await accesChantier(id);
  if (!a || !a.voir) notFound();
  const org = a.session.organizationId;
  const { controle } = await searchParams;
  const fiche = (await controlesDuProjet(org, id)).find((c) => c.id === controle);
  if (!fiche) notFound();
  const [identite, etat] = await Promise.all([identiteEntreprise(org), visasDeFiche(ficheControle(a.projet, fiche, a.session.userId, a.valider))]);
  return (
    <PageImpression retour={`/projets/${id}/controles`} libelle="Contrôles" etat={etat}>
      <DocumentControle identite={identite} projet={a.projet} controle={fiche} cases={etat.cases} />
    </PageImpression>
  );
}
