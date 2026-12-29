import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { DocumentRapportJournalier } from "@/components/taches/document-rapport-journalier";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { rapportComplet, subordonnesDe } from "@/modules/taches/rapports";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheRapportJournalier } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

export const metadata: Metadata = { title: "Rapport journalier des tâches" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Un rapport journalier soumis, sur papier à en-tête, pour signature : son
 * auteur, son supérieur ou qui suit les rapports l'impriment.
 */
export default async function RapportJournalierImprime({ params }: { params: Promise<{ id: string }> }) {
  if (!moduleOuvert("taches")) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const org = session.organizationId;
  const [droits, rapport, subordonnes] = await Promise.all([droitsActifs(), rapportComplet(org, id), subordonnesDe(org, session.userId)]);
  if (!rapport || !rapport.numero) notFound();
  const sien = rapport.userId === session.userId;
  if (!sien && !droits.has("taches.rapport.suivre") && !subordonnes.has(rapport.userId)) return <AccesRefuse droit="taches.rapport.suivre" />;
  if (!sien && rapport.statut === "brouillon") notFound();
  const identite = await identiteEntreprise(org);

  const etat = await visasDeFiche(ficheRapportJournalier(await titulairesVisas(org), rapport));
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={sien ? "/taches/rapport" : `/taches/rapports/${rapport.id}`}>Rapport</BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        <BarreVisas etat={etat} />
      </div>
      <ApercuA4>
        <DocumentRapportJournalier identite={identite} rapport={rapport} cases={etat.cases} />
      </ApercuA4>
    </main>
  );
}
