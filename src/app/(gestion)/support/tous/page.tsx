import type { Metadata } from "next";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ListeRetours } from "@/components/support/liste-retours";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { accesSupport } from "@/modules/support/acces";
import { retoursInternes } from "@/modules/support/donnees";

export const metadata: Metadata = { title: "Retours de l'entreprise" };

export default async function PageRetoursEntreprise() {
  const a = await accesSupport();
  if (!a.traiter) return <AccesRefuse droit="support.traiter" />;
  const liste = await retoursInternes(a.session.organizationId);
  return (
    <>
      <EnTetePage titre="Retours de l'entreprise" sousTitre={a.reliee ? "L'éditeur de l'application y répond" : "Les retours de tous les comptes, ceux qui attendent en premier"} />
      {liste.length === 0 ? <EtatVide titre="Aucun retour" message="Les retours des collaborateurs arriveront ici." /> : <ListeRetours liste={liste} avecAuteur repondre={!a.reliee} reliee={a.reliee} />}
    </>
  );
}
