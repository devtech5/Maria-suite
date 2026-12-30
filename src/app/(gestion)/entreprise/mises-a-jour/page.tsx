import type { Metadata } from "next";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { dateLocale, reglages } from "@/lib/reglages";
import { dateDeVersion, VERSION_APPLICATION, versionPlusRecente } from "@/lib/version";
import { estReliee, liaison } from "@/modules/support/donnees";

import { DemandeVersion, FormulaireMode } from "./formulaire";

export const metadata: Metadata = { title: "Mises à jour" };

const QUAND = dateLocale({ dateStyle: "long", timeStyle: "short" });

/** La version en service, la suivante s'il y en a une, et comment elle arrive aux utilisateurs. */
export default async function PageMisesAJour() {
  if (!(await peut("organisation.parametres.gerer"))) return <AccesRefuse droit="organisation.parametres.gerer" />;
  const session = await exigerEntreprise();
  const reliee = estReliee();
  const etat = reliee ? await liaison(session.organizationId) : null;
  const ici = dateDeVersion(VERSION_APPLICATION);
  const nouvelle = versionPlusRecente(etat?.versionEditeur, VERSION_APPLICATION) ? dateDeVersion(etat?.versionEditeur) : null;
  return (
    <>
      <EnTetePage titre="Mises à jour" sousTitre="La version de l'application et la façon dont les nouvelles arrivent" />
      <section className="mb-5 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 sm:p-6">
        <h2 className="text-sm font-semibold">Version en service</h2>
        <p className="mt-1 text-sm">{ici ? `Version du ${QUAND.format(ici)}` : "Version de développement"}</p>
        {nouvelle && <DemandeVersion quand={QUAND.format(nouvelle)} demandee={etat?.demandeePour === VERSION_APPLICATION} />}
        {reliee && !nouvelle && etat?.echangeLe && !etat.erreur && <p className="mt-1 text-sm text-valide-600">Votre application est à jour.</p>}
        {reliee && etat?.erreur && <p className="mt-2 text-sm text-danger-600">{`L'éditeur n'a pas pu être joint : ${etat.erreur}`}</p>}
      </section>
      <FormulaireMode initial={reglages().miseAJour} />
    </>
  );
}
