import type { Metadata } from "next";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { imageMarque } from "@/lib/marque";
import { reglages } from "@/lib/reglages";

import { FormulaireApplication } from "./formulaire";

export const metadata: Metadata = { title: "Application et accès" };

/** Ce qui fait de l'application celle de l'entreprise : son nom, ses adresses, ses matricules. */
export default async function PageApplication() {
  if (!(await peut("organisation.parametres.gerer"))) return <AccesRefuse droit="organisation.parametres.gerer" />;
  await exigerEntreprise();
  const r = reglages();
  return (
    <>
      <EnTetePage titre="Application et accès" sousTitre="Le nom de l'application, les adresses qui peuvent se connecter et les matricules" />
      <FormulaireApplication
        initial={{ application: r.application, nomCourt: r.nomCourt, direction: r.direction, prefixeMatricule: r.prefixeMatricule, domaines: r.domaines.join(", ") }}
        embleme={imageMarque("clair")}
        annee={new Date().getFullYear()}
      />
    </>
  );
}
