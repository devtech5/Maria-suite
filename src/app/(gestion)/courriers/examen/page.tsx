import type { Metadata } from "next";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ListeCourriers } from "@/components/courriers/liste-courriers";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { accesCourriers } from "@/modules/courriers/acces";
import { aujourdhuiPour, courriersAExaminer, type LigneCourriers } from "@/modules/courriers/donnees";

export const metadata: Metadata = { title: "Courriers à valider" };

/** Les courriers soumis : la conformité d'abord, la validation définitive ensuite. */
export default async function PageExamenCourriers() {
  const a = await accesCourriers();
  if (!a.acteur.verifier && !a.acteur.valider) return <AccesRefuse droit="courrier.verifier" />;
  const org = a.session.organizationId;
  const [{ aVerifier, aValider, decides }, aujourdhui] = await Promise.all([courriersAExaminer(org, a.acteur), aujourdhuiPour(org)]);
  const rubrique = (titre: string, vide: string, liste: LigneCourriers[]) => (
    <section className="mb-6">
      <h2 className="mb-2 font-semibold">{titre}</h2>
      {liste.length === 0 ? <p className="text-sm text-[var(--encre-douce)]">{vide}</p> : <ListeCourriers liste={liste} aujourdhui={aujourdhui} avecAuteur />}
    </section>
  );
  // Qui valide sans vérifier voit d'abord ce qui l'attend, lui.
  const verification = rubrique("À vérifier", "Aucun courrier n'attend la vérification de conformité.", aVerifier);
  const validation = rubrique(a.acteur.valider ? "À valider" : "Conformes, en attente de validation", "Aucun courrier n'attend la validation définitive.", aValider);
  return (
    <>
      <EnTetePage titre="Courriers à valider" sousTitre="Chaque courrier est vérifié, puis validé, avant de s'imprimer ou de partir" />
      {aVerifier.length + aValider.length + decides.length === 0 ? (
        <EtatVide titre="Aucun courrier à examiner" message="Un courrier soumis par son auteur arrive ici, et la cloche vous prévient." />
      ) : a.acteur.verifier ? (
        <>
          {verification}
          {validation}
        </>
      ) : (
        <>
          {validation}
          {verification}
        </>
      )}
      {decides.length > 0 && rubrique("Déjà validés", "", decides)}
    </>
  );
}
