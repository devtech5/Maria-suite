import type { Metadata } from "next";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { reglages } from "@/lib/reglages";
import { compterMontants } from "@/lib/reglages-devise";

import { FormulairePays } from "./formulaire";

export const metadata: Metadata = { title: "Pays et langue" };

/** Pays, devise, fuseau et taux proposé, avec ce que l'application y couvre. */
export default async function PagePays() {
  if (!(await peut("organisation.parametres.gerer"))) return <AccesRefuse droit="organisation.parametres.gerer" />;
  const session = await exigerEntreprise();
  const r = reglages();
  return (
    <>
      <EnTetePage titre="Pays et langue" sousTitre="La langue, la monnaie, la taxe, l'heure et les identifiants légaux suivent le pays de l'entreprise" />
      <FormulairePays
        initial={{ pays: r.pays, devise: r.devise, fuseau: r.fuseau, langue: r.langue, tauxTva: String(r.tauxTva / 100).replace(".", ",") }}
        deviseFigee={(await compterMontants(session.organizationId)) > 0}
        fuseaux={Intl.supportedValuesOf("timeZone")}
      />
    </>
  );
}
