import type { Metadata } from "next";
import Link from "next/link";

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
      <EnTetePage titre="Application et accès" sousTitre="Le nom de l'application, les adresses qui peuvent se connecter et les matricules"
        actions={
          <Link href="/entreprise/application/textes" className="inline-flex h-cible items-center rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
            Changer les intitulés
          </Link>
        }
      />
      <FormulaireApplication
        initial={{ application: r.application, nomCourt: r.nomCourt, direction: r.direction, organe: r.organe, prefixeMatricule: r.prefixeMatricule, domaines: r.domaines.join(", "), mention: r.mention }}
        embleme={imageMarque("clair")}
        annee={new Date().getFullYear()}
      />
    </>
  );
}
