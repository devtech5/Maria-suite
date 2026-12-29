import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { EnTetePage } from "@/components/ui/primitives";
import { accesPlanning } from "@/modules/planning/acces";
import { titreJour } from "@/modules/planning/affichage";
import { programmesDe } from "@/modules/planning/agenda";
import { lundiDe } from "@/modules/planning/calcul";
import { fuseauEntreprise } from "@/modules/planning/requetes";
import { ajouterJours, jourLocal } from "@/modules/presences/calcul";

import { Programmes } from "../../programmes";

export const metadata: Metadata = { title: "Programmes de la semaine" };

/** Les programmes de la Présidente : écrits une fois, appliqués aux semaines voulues. */
export default async function PageProgrammes() {
  const { session, agenda } = await accesPlanning();
  if (!agenda.tient) redirect("/planning/agenda");
  const [programmes, fuseau] = await Promise.all([programmesDe(session.organizationId, "direction"), fuseauEntreprise(session.organizationId)]);
  const lundi = lundiDe(jourLocal(new Date(), fuseau));
  const semaines = Array.from({ length: 9 }, (_, i) => ajouterJours(lundi, i * 7)).map((l, i) => ({ lundi: l, libelle: i === 0 ? "Cette semaine" : i === 1 ? "Semaine prochaine" : `Dès le ${titreJour(l)}` }));
  return (
    <>
      <EnTetePage
        titre="Programmes de la semaine"
        sousTitre="Écrivez une semaine ordinaire, puis appliquez-la. Jours fériés et places déjà prises sont sautés."
        actions={
          <Link href="/planning/agenda" className="flex h-cible items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
            Retour à l&apos;agenda
          </Link>
        }
      />
      <Programmes portee="direction" programmes={programmes.map((p) => ({ id: p.id, version: p.version, nom: p.nom, lignes: p.lignes }))} modeles={[]} peutModifier semaines={semaines} />
    </>
  );
}
