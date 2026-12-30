import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ApercuA4 } from "@/components/impression/feuille-a4";
import { DocumentNoteService } from "@/components/presences/document-note-service";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheNoteService } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";
import { jourLocal } from "@/modules/presences/calcul";
import { reglagesDe } from "@/modules/presences/creation";
import { noteDe } from "@/modules/presences/notes";
import { prepareNotes } from "@/modules/presences/notes-regles";

export const metadata: Metadata = { title: "Note de service" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Une note publiée s'adresse à tout le personnel : chaque compte la lit. Avant, seuls ceux qui la préparent. */
export default async function NoteServiceImprimee({ params }: { params: Promise<{ id: string }> }) {
  if (!moduleOuvert("presences")) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const org = (await exigerEntreprise()).organizationId;
  const note = await noteDe(org, id);
  if (!note || (note.statut === "a_valider" && !prepareNotes(await droitsActifs()))) notFound();

  const [identite, r, titulaires] = await Promise.all([identiteEntreprise(org), reglagesDe(org), titulairesVisas(org)]);
  const etat = await visasDeFiche(ficheNoteService(titulaires, note));
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href="/presences/notes">Notes de service</BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        <BarreVisas etat={etat} />
      </div>
      <ApercuA4>
        <DocumentNoteService identite={identite} note={note} jour={jourLocal(note.publieeLe ?? new Date(), r.fuseau)} cases={etat.cases} />
      </ApercuA4>
    </main>
  );
}
