import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { DocumentDiscipline, TITRES_PIECE, type PieceDiscipline } from "@/components/discipline/document-discipline";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesDiscipline } from "@/modules/discipline/acces";
import { peutConduire } from "@/modules/discipline/regles";
import { dossierPour, reglementEnVigueur } from "@/modules/discipline/requetes";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheDiscipline } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

export const metadata: Metadata = { title: "Dossier disciplinaire" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Les lettres d'un dossier, pour qui peut le lire et pour lui seul : être
 * attendu dans une case du circuit n'ouvre pas un dossier disciplinaire.
 */
export default async function DisciplineImprimee({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ piece?: string }> }) {
  if (!moduleOuvert("discipline")) notFound();
  const { id } = await params;
  const { piece: demandee = "rapport" } = await searchParams;
  if (!UUID.test(id) || !Object.hasOwn(TITRES_PIECE, demandee)) notFound();
  const piece = demandee as PieceDiscipline;
  const a = await accesDiscipline();
  if (!a.utiliser) return <AccesRefuse droit="discipline.utiliser" />;
  const org = a.session.organizationId;
  const d = await dossierPour(org, a.acteur, id);
  if (!d || (piece === "rapport" && d.concerne) || (piece === "demande" && !d.demandeeLe) || (piece === "sanction" && !d.sanction)) notFound();
  const [titulaires, identite, reglement] = await Promise.all([titulairesVisas(org), identiteEntreprise(org), reglementEnVigueur(org)]);
  const etat = await visasDeFiche(ficheDiscipline(titulaires, d, piece, { decideurs: a.decideurs, conduit: peutConduire(a.acteur, d) }));
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/discipline/${d.id}`}>Dossier</BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        <BarreVisas etat={etat} />
      </div>
      <ApercuA4>
        <DocumentDiscipline identite={identite} dossier={d} piece={piece} cases={etat.cases} reglement={reglement} />
      </ApercuA4>
    </main>
  );
}
