import type { Metadata } from "next";
import Link from "next/link";

import { EditeurOrdre } from "@/components/ordres-mission/editeur";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { accesOrdres } from "@/modules/ordres-mission/acces";
import { choixOrdre, departements } from "@/modules/ordres-mission/ordres";
import { emetPour } from "@/modules/ordres-mission/regles";
import { aujourdhuiPour } from "@/modules/perdiem/requetes";

export const metadata: Metadata = { title: "Nouvel ordre de mission" };

export default async function PageNouvelOrdre() {
  const { session, acteur } = await accesOrdres();
  const org = session.organizationId;
  const [tous, choix, aujourdhui] = await Promise.all([departements(org), choixOrdre(org), aujourdhuiPour(org)]);
  const ouverts = tous.filter((d) => d.emetteur && emetPour(acteur, d.id));
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href="/ordres-mission" className="text-marque-600 hover:underline">
          ← Ordres de mission
        </Link>
      </p>
      <EnTetePage titre="Nouvel ordre de mission" />
      {ouverts.length === 0 ? (
        <EtatVide titre="Votre département n'émet pas d'ordre de mission" message="La direction ouvre un département depuis « Ordres de mission › Départements »." />
      ) : (
        <EditeurOrdre
          id={null}
          version={0}
          departements={ouverts}
          serviceId={ouverts.find((d) => d.id === acteur.serviceId)?.id ?? ouverts[0].id}
          choix={choix}
          initial={{ objet: "", destination: "", depart: aujourdhui, retour: aujourdhui, transport: "vehicule_service", transportPrecision: null, hebergement: null, instructions: null, baremeId: null, missionnaires: [], frais: [] }}
          mode="emettre"
          supprimable={false}
        />
      )}
    </>
  );
}
