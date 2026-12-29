import { notFound } from "next/navigation";

import { ApercuA4 } from "@/components/impression/feuille-a4";
import { DocumentJournalChantier, DocumentSuiviChantier } from "@/components/projets/document-journal";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { FICHES, type ModeleFiche } from "@/modules/projets/journal-regles";
import { fichePreparee, pageDuJour } from "@/modules/projets/journal";
import { accesChantier } from "@/modules/projets/journal-acces";
import { ENTETE_FICHE, FICHE_VIDE } from "@/modules/projets/journal-fiche";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheChantier } from "@/modules/documents/visas/fiches";

export interface ParamsImpressionFiche {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ jour?: string }>;
}

/**
 * Une fiche d'un chantier (`[id]` du projet) : celle du jour
 * demandé (`?jour=AAAA-MM-JJ`), ou sans jour, la fiche vierge à remplir à la
 * main, en-tête du chantier déjà porté.
 */
export async function ImpressionFiche({ modele, params, searchParams }: ParamsImpressionFiche & { modele: ModeleFiche }) {
  if (!moduleOuvert("projet")) notFound();
  const { id } = await params;
  const acces = await accesChantier(id);
  if (!acces || !acces.voir) notFound();
  const { jour } = await searchParams;
  if (jour !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(jour)) notFound();
  const org = acces.session.organizationId;
  const [identite, page] = await Promise.all([identiteEntreprise(org), jour ? pageDuJour(org, id, jour, modele) : null]);
  if (jour && !page) notFound();

  let fiche = page?.fiche ?? FICHE_VIDE;
  if (!page) {
    const preparee = await fichePreparee(org, id, "9999-12-31", identite.nom, modele);
    fiche = { ...FICHE_VIDE, ...Object.fromEntries(ENTETE_FICHE.map((c) => [c, preparee[c]])) };
  }

  const { titre, segment } = FICHES[modele];
  const Document = modele === "suivi" ? DocumentSuiviChantier : DocumentJournalChantier;

  const etat = page ? await visasDeFiche(ficheChantier(modele, acces.projet, page, acces.session.userId, acces.valider)) : null;
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/projets/${id}/${segment}${jour ? `?jour=${jour}` : ""}`}>{titre}</BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        {etat && <BarreVisas etat={etat} />}
      </div>
      <ApercuA4>
        <Document identite={identite} projet={acces.projet} page={page} fiche={fiche} cases={etat?.cases} />
      </ApercuA4>
    </main>
  );
}
