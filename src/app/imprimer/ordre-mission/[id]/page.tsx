import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { DocumentOrdreMission } from "@/components/ordres-mission/document";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { attenduSur, visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheOrdreMission } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";
import { accesOrdres } from "@/modules/ordres-mission/acces";
import { examine, ordreComplet } from "@/modules/ordres-mission/ordres";
import { estUuid, estValide, voitOrdre } from "@/modules/ordres-mission/regles";

export const metadata: Metadata = { title: "Ordre de mission" };

/** L'ordre de mission à signer et à imprimer. Avant la validation de la direction, il ne s'imprime pas. */
export default async function OrdreMissionImprime({ params }: { params: Promise<{ id: string }> }) {
  if (!moduleOuvert("missions")) notFound();
  const { id } = await params;
  if (!estUuid(id)) notFound();
  const { session, acteur, consulter } = await accesOrdres();
  const complet = await ordreComplet(session.organizationId, id);
  if (!complet) notFound();
  const fiche = ficheOrdreMission(await titulairesVisas(session.organizationId), complet);
  if (!(consulter && voitOrdre(acteur, examine(complet.ordre, complet.missionnaires))) && !(await attenduSur(fiche))) return <AccesRefuse droit="missions.ordre.reviser" />;
  if (!estValide(complet.ordre.statut)) redirect(`/ordres-mission/${id}`);
  const [identite, etat] = await Promise.all([identiteEntreprise(session.organizationId), visasDeFiche(fiche)]);
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/ordres-mission/${id}`}>Ordre de mission</BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        <BarreVisas etat={etat} />
      </div>
      <ApercuA4>
        <DocumentOrdreMission identite={identite} complet={complet} cases={etat.cases} />
      </ApercuA4>
    </main>
  );
}
