import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { DocumentEvaluation } from "@/components/taches/document-evaluation";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { evaluationComplete } from "@/modules/taches/evaluations";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { attenduSur, visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheEvaluation } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

export const metadata: Metadata = { title: "Fiche d'évaluation" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * La fiche d'évaluation d'un collaborateur, sur papier à en-tête, pour
 * signature. Qui évalue l'imprime à tout moment (un brouillon porte la
 * mention « Brouillon ») ; le collaborateur imprime la sienne une fois
 * publiée.
 */
export default async function FicheEvaluationImprimee({ params }: { params: Promise<{ id: string }> }) {
  if (!moduleOuvert("taches")) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const org = session.organizationId;
  const [droits, fiche] = await Promise.all([droitsActifs(), evaluationComplete(org, id)]);
  if (!fiche) notFound();
  const evaluer = droits.has("taches.evaluer");
  const sienne = fiche.evaluation.userId === session.userId && fiche.evaluation.statut === "publiee";
  const visee = ficheEvaluation(await titulairesVisas(org), fiche);
  if (!evaluer && !sienne && !(await attenduSur(visee))) return <AccesRefuse droit="taches.evaluer" />;
  const identite = await identiteEntreprise(org);

  const etat = await visasDeFiche(visee);
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/taches/evaluations/${id}`}>Évaluation</BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        <BarreVisas etat={etat} />
      </div>
      <ApercuA4>
        <DocumentEvaluation identite={identite} fiche={fiche} cases={etat.cases} />
      </ApercuA4>
    </main>
  );
}
