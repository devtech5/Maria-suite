import type { Metadata } from "next";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ChoixDepartements } from "@/components/ordres-mission/gestes";
import { EnTetePage } from "@/components/ui/primitives";
import { accesOrdres } from "@/modules/ordres-mission/acces";
import { departements } from "@/modules/ordres-mission/ordres";

export const metadata: Metadata = { title: "Départements en mission" };

export default async function PageDepartementsMission() {
  const { session, acteur } = await accesOrdres();
  if (!acteur.valider) return <AccesRefuse droit="missions.ordre.valider" />;
  return (
    <>
      <EnTetePage titre="Départements qui émettent des ordres de mission" sousTitre="Un collaborateur d'un département coché prépare les ordres de son département. L'assistant(e) et la direction en préparent pour tous les départements cochés." />
      <ChoixDepartements departements={await departements(session.organizationId)} />
    </>
  );
}
