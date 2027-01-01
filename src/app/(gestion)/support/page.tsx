import type { Metadata } from "next";

import { FormulaireRetour } from "@/components/support/formulaire-retour";
import { ListeRetours } from "@/components/support/liste-retours";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { droitsActifs } from "@/lib/droits/garde";
import { modulesOuverts } from "@/lib/modules/garde";
import { groupesVisibles } from "@/lib/navigation";
import { accesSupport } from "@/modules/support/acces";
import { mesRetours } from "@/modules/support/donnees";

export const metadata: Metadata = { title: "Support" };

/** Écrire au support, et suivre ce que devient chaque retour. */
export default async function PageSupport() {
  const a = await accesSupport();
  const liste = await mesRetours(a.session.organizationId, a.session.userId);
  const ecrans = [...new Set(groupesVisibles(await droitsActifs(), modulesOuverts(), a.session.entreesMasquees).flatMap((g) => g.modules.map((m) => m.libelle)))].sort((x, y) => x.localeCompare(y, "fr"));
  return (
    <>
      <EnTetePage titre="Support" sousTitre="Donnez votre avis, proposez une idée, signalez un problème : vos retours améliorent l'application" actions={<FormulaireRetour ecrans={ecrans} reliee={a.reliee} />} />
      {liste.length === 0 ? <EtatVide titre="Aucun retour envoyé" message="Un écran qui bloque, un calcul étonnant, une fonction qui vous manque : écrivez-le, la réponse arrivera ici." /> : <ListeRetours liste={liste} reliee={a.reliee} />}
    </>
  );
}
