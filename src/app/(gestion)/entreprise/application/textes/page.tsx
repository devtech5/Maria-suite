import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage } from "@/components/ui/primitives";
import { enLangue } from "@/langue/traduire";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { GROUPES_MODULES } from "@/lib/navigation";
import { reglages } from "@/lib/reglages";

import { FormulaireTextes } from "./formulaire";

export const metadata: Metadata = { title: "Intitulés de l'écran" };

/** Les mots du menu, tels que l'écran les écrit sans remplacement. */
const intitulesDuMenu = () => [...new Set(GROUPES_MODULES.flatMap((g) => [g.titre, ...g.modules.map((m) => m.libelle)]).map(enLangue))];

/** Remplacer un intitulé de l'application par celui de la maison. */
export default async function PageTextes() {
  if (!(await peut("organisation.parametres.gerer"))) return <AccesRefuse droit="organisation.parametres.gerer" />;
  await exigerEntreprise();
  return (
    <>
      <EnTetePage
        titre="Intitulés de l'écran"
        sousTitre="Appelez les choses comme on les appelle chez vous"
        actions={
          <Link href="/entreprise/application" className="text-sm font-semibold text-marque-600 hover:underline">
            Retour à l&apos;application
          </Link>
        }
      />
      <FormulaireTextes initial={Object.entries(reglages().textes).map(([de, vers]) => ({ de, vers }))} propositions={intitulesDuMenu()} />
    </>
  );
}
