import type { Metadata } from "next";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { BoutonsNouveau, ListeCourriers, RechercheCourriers } from "@/components/courriers/liste-courriers";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { accesCourriers } from "@/modules/courriers/acces";
import { aujourdhuiPour, tousLesCourriers } from "@/modules/courriers/donnees";

export const metadata: Metadata = { title: "Tous les courriers" };

/** Les courriers rédigés par toute l'entreprise, sauf les confidentiels des autres. */
export default async function PageTousLesCourriers({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const recherche = typeof q === "string" ? q : "";
  const a = await accesCourriers();
  if (!a.voitTout) return <AccesRefuse droit="documents.consulter" />;
  const org = a.session.organizationId;
  const [liste, aujourdhui] = await Promise.all([tousLesCourriers(org, a.acteur, recherche), aujourdhuiPour(org)]);
  return (
    <>
      <EnTetePage titre="Tous les courriers" sousTitre="Rédigés dans l'entreprise ; les confidentiels des autres n'y figurent pas" actions={<BoutonsNouveau />} />
      {(liste.length > 0 || recherche) && <RechercheCourriers valeur={recherche} />}
      {liste.length === 0 ? <EtatVide titre="Aucun courrier" message={recherche ? "Aucun courrier ne correspond à cette recherche." : "Les courriers rédigés par chacun se retrouvent ici."} /> : <ListeCourriers liste={liste} aujourdhui={aujourdhui} avecAuteur />}
    </>
  );
}
