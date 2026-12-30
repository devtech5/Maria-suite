import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import type { RegimeFne } from "@/modules/fne/regles";
import { fneDisponible, lireReglagesFne } from "@/modules/fne/service";

import { FormulaireFne } from "./formulaire";

export const metadata: Metadata = { title: "Facture normalisée (FNE)" };

/** Raccordement à la DGI : facultatif, éteint par défaut. Les clés ne descendent jamais au navigateur. */
export default async function PageFne() {
  if (!(await peut("organisation.parametres.gerer"))) return <AccesRefuse droit="organisation.parametres.gerer" />;
  const session = await exigerEntreprise();
  if (!fneDisponible()) notFound();
  const r = await lireReglagesFne(session.organizationId);
  return (
    <>
      <EnTetePage titre="Facture normalisée (FNE)" sousTitre="Faire certifier les factures par la DGI, sans quitter l'application" />
      <FormulaireFne
        initial={{
          actif: r?.actif ?? false,
          environnement: r?.environnement === "production" ? "production" : "test",
          adresseProduction: r?.adresseProduction ?? "",
          cleTest: "",
          cleProduction: "",
          etablissement: r?.etablissement ?? "",
          pointDeVente: r?.pointDeVente ?? "",
          regime: (r?.regime ?? "RNI") as RegimeFne,
        }}
        cles={{ test: Boolean(r?.cleTestChiffre), production: Boolean(r?.cleProductionChiffre) }}
      />
    </>
  );
}
