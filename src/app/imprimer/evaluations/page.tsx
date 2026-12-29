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
import { evaluationsDePeriode } from "@/modules/taches/evaluations";
import { estJour, libellePeriode } from "@/modules/taches/evaluations-regles";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheEvaluation } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

export const metadata: Metadata = { title: "Fiches d'évaluation" };

/**
 * Les fiches d'évaluation de tous les collaborateurs d'une période, une page
 * chacun, à imprimer d'un coup. Réservé à qui évalue.
 */
export default async function FichesEvaluationImprimees({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!moduleOuvert("taches")) notFound();
  const { debut, fin } = await searchParams;
  if (!estJour(debut) || !estJour(fin) || debut > fin) notFound();
  const session = await exigerEntreprise();
  const org = session.organizationId;
  const droits = await droitsActifs();
  if (!droits.has("taches.evaluer")) return <AccesRefuse droit="taches.evaluer" />;
  const [fiches, identite, titulaires] = await Promise.all([evaluationsDePeriode(org, debut, fin), identiteEntreprise(org), titulairesVisas(org)]);
  // Les signatures déjà posées s'impriment ; on signe depuis la fiche de chacun.
  const visas = await Promise.all(fiches.map((f) => visasDeFiche(ficheEvaluation(titulaires, f))));

  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href={`/taches/evaluations?debut=${debut}&fin=${fin}`}>Évaluations</BoutonRetour>
        <p className="text-sm text-[var(--encre-douce)]">
          {fiches.length} fiche(s) · {libellePeriode(debut, fin)}
        </p>
        {fiches.length > 0 && <BoutonImprimer />}
      </div>
      {fiches.length === 0 ? (
        <p className="mx-auto max-w-[210mm] px-4 text-sm text-[var(--encre-douce)]">Aucune fiche établie pour cette période. Établissez-les depuis le classement.</p>
      ) : (
        <ApercuA4>
          <div className="space-y-6 print:space-y-0">
            {fiches.map((f, i) => (
              <div key={f.evaluation.id} className="[break-after:page] last:[break-after:auto]">
                <DocumentEvaluation identite={identite} fiche={f} cases={visas[i].cases} />
              </div>
            ))}
          </div>
        </ApercuA4>
      )}
    </main>
  );
}
