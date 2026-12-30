import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SaisieReference } from "@/components/bilan/saisie-reference";
import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage } from "@/components/ui/primitives";
import { sessionBilan } from "@/modules/bilan/acces";
import { referenceDe } from "@/modules/bilan/bilan";
import { EXERCICE_MIN } from "@/modules/bilan/regles";
import { jourLocal } from "@/modules/presences/calcul";

export const metadata: Metadata = { title: "Chiffres de référence" };

/** Les totaux d'un exercice que l'application ne porte pas en entier. */
export default async function PageReference({ searchParams }: PageProps<"/bilan/chiffres">) {
  const { session, saisir } = await sessionBilan();
  if (!saisir) return <AccesRefuse droit="comptabilite.ecriture.enregistrer" />;
  const courant = Number(jourLocal(new Date()).slice(0, 4));
  const exercice = Number((await searchParams).exercice ?? courant - 1);
  if (!Number.isInteger(exercice) || exercice < EXERCICE_MIN || exercice >= courant) notFound();
  const reference = await referenceDe(session.organizationId, exercice);
  return (
    <>
      <Link href={`/bilan?exercice=${exercice + 1}`} className="mb-2 inline-block text-sm text-marque-600 hover:underline">
        ← Bilan {exercice + 1}
      </Link>
      <EnTetePage titre={`Chiffres ${exercice}`} sousTitre={`Saisissez les totaux ${exercice} que vous connaissez : le bilan ${exercice + 1} s'y comparera. Laissez vide ce que vous ignorez.`} />
      <SaisieReference exercice={exercice} valeurs={reference?.valeurs ?? {}} source={reference?.source ?? ""} />
    </>
  );
}
