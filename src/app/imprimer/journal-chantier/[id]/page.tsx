import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ApercuA4 } from "@/components/impression/feuille-a4";
import { DocumentJournalChantier } from "@/components/projets/document-journal";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { fichePreparee, pageDuJour } from "@/modules/projets/journal";
import { accesChantier } from "@/modules/projets/journal-acces";
import { ENTETE_FICHE, FICHE_VIDE } from "@/modules/projets/journal-fiche";

export const metadata: Metadata = { title: "Journal de chantier" };

/**
 * La fiche journalière d'un chantier (`[id]` du projet) : celle du jour
 * demandé (`?jour=AAAA-MM-JJ`), ou sans jour, la fiche vierge à remplir à la
 * main, en-tête du chantier déjà porté.
 */
export default async function JournalChantierImprime({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ jour?: string }> }) {
  if (!moduleOuvert("projet")) notFound();
  const { id } = await params;
  const acces = await accesChantier(id);
  if (!acces || !acces.voir) notFound();
  const { jour } = await searchParams;
  if (jour !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(jour)) notFound();
  const org = acces.session.organizationId;
  const [identite, page] = await Promise.all([identiteEntreprise(org), jour ? pageDuJour(org, id, jour) : null]);
  if (jour && !page) notFound();

  let fiche = page?.fiche ?? FICHE_VIDE;
  if (!page) {
    const preparee = await fichePreparee(org, id, "9999-12-31", identite.nom);
    fiche = { ...FICHE_VIDE, ...Object.fromEntries(ENTETE_FICHE.map((c) => [c, preparee[c]])) };
  }

  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/projets/${id}/journal${jour ? `?jour=${jour}` : ""}`}>Journal</BoutonRetour>
        <BoutonImprimer />
      </div>
      <ApercuA4>
        <DocumentJournalChantier identite={identite} projet={acces.projet} page={page} fiche={fiche} />
      </ApercuA4>
    </main>
  );
}
