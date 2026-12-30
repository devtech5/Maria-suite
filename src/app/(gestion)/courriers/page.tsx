import type { Metadata } from "next";

import { BoutonsNouveau, ListeCourriers, RechercheCourriers } from "@/components/courriers/liste-courriers";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { accesCourriers } from "@/modules/courriers/acces";
import { aujourdhuiPour, mesCourriers } from "@/modules/courriers/donnees";

export const metadata: Metadata = { title: "Courriers" };

/** Ce que j'ai écrit ou importé, et où en est chaque courrier. */
export default async function PageCourriers({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  const recherche = typeof q === "string" ? q : "";
  const a = await accesCourriers();
  const org = a.session.organizationId;
  const [liste, aujourdhui] = await Promise.all([mesCourriers(org, a.session.userId, recherche), aujourdhuiPour(org)]);
  return (
    <>
      <EnTetePage titre="Courriers" sousTitre="Écrire ou importer un courrier, le faire valider, puis l'imprimer, l'envoyer ou l'imputer" actions={<BoutonsNouveau />} />
      {liste.length === 0 && !recherche ? (
        <EtatVide titre="Aucun courrier" message="Écrivez votre courrier, ou importez une photo, un Word ou un PDF : le contenu est récupéré et posé sur le papier à en-tête de l'entreprise." />
      ) : (
        <>
          <RechercheCourriers valeur={recherche} />
          {liste.length === 0 ? <EtatVide titre="Aucun résultat" message="Aucun de vos courriers ne correspond à cette recherche." /> : <ListeCourriers liste={liste} aujourdhui={aujourdhui} />}
        </>
      )}
    </>
  );
}
