import type { Metadata } from "next";
import Link from "next/link";

import { EnTetePage } from "@/components/ui/primitives";
import { accesPlanning } from "@/modules/planning/acces";
import { programmesDe, semainesTypesSuivies, tientProgrammes } from "@/modules/planning/agenda";
import { MODELES_SEMAINE } from "@/modules/planning/modeles";
import { fuseauEntreprise } from "@/modules/planning/requetes";
import { jourLocal } from "@/modules/presences/calcul";

import { Programmes } from "../../programmes";

export const metadata: Metadata = { title: "Semaines types" };

/** Les semaines types de l'entreprise : une par métier, attribuées ensuite à qui les suit. */
export default async function PageSemaines() {
  const { session, agenda } = await accesPlanning();
  const org = session.organizationId;
  const [programmes, fuseau] = await Promise.all([programmesDe(org, "equipe"), fuseauEntreprise(org)]);
  const suivies = await semainesTypesSuivies(org, jourLocal(new Date(), fuseau));
  const peutModifier = tientProgrammes(agenda, "equipe");
  return (
    <>
      <EnTetePage
        titre="Semaines types"
        sousTitre="Le déroulé habituel d'un métier, jour par jour. Corriger une semaine type corrige le planning de tous ceux qui la suivent."
        actions={
          <Link href="/planning/horaires" className="flex h-cible items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
            Attribuer une semaine type
          </Link>
        }
      />
      <Programmes portee="equipe" programmes={programmes.map((p) => ({ id: p.id, version: p.version, nom: p.nom, lignes: p.lignes }))} modeles={MODELES_SEMAINE.map(({ nom, description, lignes }) => ({ nom, description, lignes }))} peutModifier={peutModifier} />
      {suivies.length > 0 && (
        <p className="mt-4 text-sm text-[var(--encre-douce)]">
          Suivies par : {suivies.map((s) => `${s.nom} (${s.programme})`).join(", ")}.
        </p>
      )}
    </>
  );
}
