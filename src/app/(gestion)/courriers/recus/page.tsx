import type { Metadata } from "next";

import { ListeCourriers, RechercheCourriers } from "@/components/courriers/liste-courriers";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { accesCourriers } from "@/modules/courriers/acces";
import { aujourdhuiPour, courriersRecus } from "@/modules/courriers/donnees";

export const metadata: Metadata = { title: "Courriers reçus" };

/** Ce qui est imputé à mon département, ou à moi. */
export default async function PageCourriersRecus({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const recherche = typeof q === "string" ? q : "";
  const a = await accesCourriers();
  const org = a.session.organizationId;
  const [liste, aujourdhui] = await Promise.all([courriersRecus(org, a.acteur, recherche), aujourdhuiPour(org)]);
  return (
    <>
      <EnTetePage titre="Courriers reçus" sousTitre="Les courriers imputés à votre département : accuser réception, répondre" />
      {a.acteur.serviceIds.length === 0 && <p className="mb-4 rounded-xl bg-alerte-50 px-4 py-3 text-sm text-alerte-600">Votre fiche au Personnel n&apos;indique aucun département : vous ne voyez ici que les courriers adressés à votre nom.</p>}
      {liste.length === 0 && !recherche ? (
        <EtatVide titre="Aucun courrier reçu" message="Un courrier imputé à votre département arrive ici, et la cloche vous prévient." />
      ) : (
        <>
          <RechercheCourriers valeur={recherche} />
          {liste.length === 0 ? <EtatVide titre="Aucun résultat" message="Aucun courrier reçu ne correspond à cette recherche." /> : <ListeCourriers liste={liste} aujourdhui={aujourdhui} avecAuteur recus />}
        </>
      )}
    </>
  );
}
