import type { Metadata } from "next";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { parametre, PARAMETRES, type CleParametre } from "@/lib/parametres";

import { FormulaireRegles } from "./formulaire";

export const metadata: Metadata = { title: "Règles de gestion" };

/** Les délais, seuils, taux et horaires que l'entreprise règle elle-même. */
export default async function PageRegles() {
  if (!(await peut("organisation.parametres.gerer"))) return <AccesRefuse droit="organisation.parametres.gerer" />;
  await exigerEntreprise();
  const initial = Object.fromEntries((Object.keys(PARAMETRES) as CleParametre[]).map((cle) => [cle, parametre(cle)])) as Record<CleParametre, number>;
  return (
    <>
      <EnTetePage titre="Règles de gestion" sousTitre="Les délais, les seuils et les horaires que suit l'application" />
      <FormulaireRegles initial={initial} />
    </>
  );
}
