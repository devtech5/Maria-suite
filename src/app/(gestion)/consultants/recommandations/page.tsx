import type { Metadata } from "next";

import { ListeRecommandations } from "@/components/consultants/recommandations";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { accesConsultants } from "@/modules/consultants/acces";
import { recommandationsDe } from "@/modules/consultants/requetes";
import { jourLocal } from "@/modules/presences/calcul";

export const metadata: Metadata = { title: "Recommandations des cabinets" };

export default async function PageRecommandations() {
  const { session, acteur } = await accesConsultants();
  const liste = await recommandationsDe(session.organizationId, acteur);
  return (
    <>
      <EnTetePage titre="Recommandations des cabinets" sousTitre={acteur.consulter ? "Ce que les cabinets demandent de faire, qui s'en charge et pour quand." : "Celles qui vous sont confiées."} />
      {liste.length === 0 ? (
        <EtatVide titre="Aucune recommandation" message="Elles s'ajoutent depuis la fiche de chaque cabinet, après une visite ou à la lecture d'un rapport." />
      ) : (
        <ListeRecommandations liste={liste} acteur={acteur} aujourdhui={jourLocal(new Date())} avecCabinet />
      )}
    </>
  );
}
