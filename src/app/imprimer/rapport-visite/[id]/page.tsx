import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { DocumentVisite } from "@/components/visites/document";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { attenduSur, visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheRapportVisite } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";
import { visiteDe } from "@/modules/projets/visites";
import { accesVisites } from "@/modules/projets/visites-acces";
import { estIdentifiant } from "@/modules/projets/visites-regles";

export const metadata: Metadata = { title: "Rapport de visite" };

export default async function RapportVisiteImprime({ params }: { params: Promise<{ id: string }> }) {
  if (!moduleOuvert("projet")) notFound();
  const { id } = await params;
  if (!estIdentifiant(id)) notFound();
  const a = await accesVisites();
  const org = a.session.organizationId;
  const v = await visiteDe(org, a.acteur, id);
  if (!v) notFound();
  const visee = ficheRapportVisite(await titulairesVisas(org), v);
  if (!a.consulter && !(await attenduSur(visee))) return <AccesRefuse droit="projet.consulter" />;
  const [identite, etat] = await Promise.all([identiteEntreprise(org), visasDeFiche(visee)]);

  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/projets/visites/${id}`}>Rapport</BoutonRetour>
        <BoutonImprimer />
      </div>
      {!visee.fermee && (
        <div className="px-4 print:hidden">
          <BarreVisas etat={etat} />
        </div>
      )}
      <ApercuA4>
        <DocumentVisite identite={identite} visite={v} cases={etat.cases} />
      </ApercuA4>
    </main>
  );
}
