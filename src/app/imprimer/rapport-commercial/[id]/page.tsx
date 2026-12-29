import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { DocumentRapport } from "@/components/activite-commerciale/document-rapport";
import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesActivite } from "@/modules/activite-commerciale/acces";
import { rapportParId } from "@/modules/activite-commerciale/requetes";
import { attenduSur, visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheRapportCommercial } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

export const metadata: Metadata = { title: "Rapport commercial" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Le rapport hebdomadaire transmis, sur papier à en-tête. Un brouillon ne s'imprime pas : ses chiffres bougent encore. */
export default async function RapportCommercialImprime({ params }: { params: Promise<{ id: string }> }) {
  if (!moduleOuvert("tiers")) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const a = await accesActivite();
  const org = a.session.organizationId;
  const r = await rapportParId(org, id);
  if (!r || r.statut === "brouillon") notFound();
  const visee = ficheRapportCommercial(await titulairesVisas(org), r);
  const sien = r.commercialUserId === a.session.userId;
  if (!a.superviser && !sien && !(await attenduSur(visee))) return <AccesRefuse droit="commercial.prospection.superviser" />;
  const [identite, etat] = await Promise.all([identiteEntreprise(org), visasDeFiche(visee)]);

  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/commercial/activite/rapports/${id}`}>Rapport</BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        <BarreVisas etat={etat} />
      </div>
      <ApercuA4>
        <DocumentRapport identite={identite} rapport={r} cases={etat.cases} />
      </ApercuA4>
    </main>
  );
}
