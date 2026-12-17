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

export const metadata: Metadata = { title: "Rapport journalier des tâches" };

/**
 * La fiche VIERGE du rapport journalier, sur papier à en-tête, pour le
 * personnel qui la remplit à la main (terrain, sans compte) : le responsable
 * la saisit ou la classe.
 */
export default async function RapportJournalierVierge() {
  if (!moduleOuvert("taches")) notFound();
  const session = await exigerEntreprise();
  const droits = await droitsActifs();
  if (!droits.has("taches.consulter")) return <AccesRefuse droit="taches.consulter" />;
  const identite = await identiteEntreprise(session.organizationId);

  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href="/taches/rapport">Mon rapport</BoutonRetour>
        <BoutonImprimer />
      </div>
      <ApercuA4>
        <DocumentRapportJournalier identite={identite} rapport={null} />
      </ApercuA4>
    </main>
  );
}
