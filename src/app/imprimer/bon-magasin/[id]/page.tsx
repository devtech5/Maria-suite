import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DocumentBon } from "@/components/magasin/document-bon";
import { PageImpression } from "@/components/technicien/impression";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheBonMagasin } from "@/modules/documents/visas/fiches";
import { accesMagasin } from "@/modules/magasin/acces";
import { conduit, tient } from "@/modules/magasin/regles";
import { bonPour, nomComplet } from "@/modules/magasin/requetes";

export const metadata: Metadata = { title: "Bon de magasin" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ImprimerBonMagasin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!moduleOuvert("magasin") || !UUID.test(id)) notFound();
  const a = await accesMagasin();
  const b = await bonPour(a.org, a.siteIds, id);
  if (!b) notFound();
  const site = a.sites.find((s) => s.id === b.siteId)!;
  const autre = b.autreSiteId ? a.tous.find((s) => s.id === b.autreSiteId) : null;
  const [identite, etat] = await Promise.all([identiteEntreprise(a.org), visasDeFiche(ficheBonMagasin(nomComplet(site), b, a.acteur.userId, { tient: tient(a.acteur, site), conduit: conduit(a.acteur, site) }))]);
  return (
    <PageImpression retour={`/magasin/bons/${b.id}`} libelle={b.numero} etat={etat}>
      <DocumentBon identite={identite} sens={b.sens} bon={b} site={nomComplet(site)} autreSite={autre ? nomComplet(autre) : null} cases={etat.cases} />
    </PageImpression>
  );
}
