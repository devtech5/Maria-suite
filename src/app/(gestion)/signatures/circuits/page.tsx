import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ReglageCircuit } from "@/components/signatures/reglage-circuit";
import { EnTetePage } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { circuitsRegles } from "@/modules/documents/visas/donnees";
import { titulairesVisas } from "@/modules/documents/visas/postes";
import { CIRCUITS_DEPART, peutReglerCircuits, PLACE_POSTE, TYPES_FICHE, type TypeFiche } from "@/modules/documents/visas/regles";

export const metadata: Metadata = { title: "Circuits de signature" };

/** Qui signe chaque fiche, et dans quel ordre. */
export default async function PageCircuits() {
  const session = await exigerEntreprise();
  if (!peutReglerCircuits(await droitsActifs())) return <AccesRefuse droit="budgets.direction.valider" />;
  const [regles, titulaires] = await Promise.all([circuitsRegles(session.organizationId), titulairesVisas(session.organizationId)]);
  const postes = titulaires.postes
    .map((p) => ({ place: `${PLACE_POSTE}${p.id}`, qualite: p.libelle, nom: titulaires.du(p.libelle).nom ?? null }))
    .sort((a, b) => a.qualite.localeCompare(b.qualite, "fr"));

  return (
    <>
      <Link href="/signatures" className="mb-4 inline-block text-sm text-[var(--encre-douce)] hover:underline">
        ← Documents signés
      </Link>
      <EnTetePage titre="Circuits de signature" sousTitre="Qui signe chaque fiche, et dans quel ordre" />
      <p className="mb-5 max-w-[70ch] text-sm text-[var(--encre-douce)]">
        Le responsable hiérarchique vient de{" "}
        <Link href="/rh/organigramme" className="font-semibold text-[var(--encre)] underline">
          l&apos;organigramme
        </Link>{" "}
        : changez-le là-bas, les fiches suivent. Un poste ajouté ici se signe par le collaborateur qui le tient au Personnel.
      </p>
      <div className="space-y-2">
        {(Object.keys(TYPES_FICHE) as TypeFiche[]).map((type) => {
          const regle = regles.get(type);
          return <ReglageCircuit key={`${type}-${JSON.stringify(regle ?? null)}`} type={type} titre={TYPES_FICHE[type]} depart={CIRCUITS_DEPART[type].map(({ place, qualite }) => ({ place, qualite }))} postes={postes} etapes={regle?.etapes.map((e) => e.place) ?? null} dansLOrdre={regle?.dansLOrdre ?? true} />;
        })}
      </div>
    </>
  );
}
