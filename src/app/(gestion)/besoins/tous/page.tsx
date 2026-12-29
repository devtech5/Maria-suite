import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ListeBesoins } from "@/components/besoins/liste-besoins";
import { CLASSE_CHAMP_COMPACT, EnTetePage, EtatVide } from "@/components/ui/primitives";
import { accesBesoins } from "@/modules/besoins/acces";
import { departementsPossibles, tousLesBesoins } from "@/modules/besoins/requetes";

export const metadata: Metadata = { title: "Besoins de tous les départements" };

/** La vue centralisée : tous les formulaires, filtrables par département sollicité. */
export default async function PageTousLesBesoins({ searchParams }: PageProps<"/besoins/tous">) {
  const a = await accesBesoins();
  if (!a.acteur.superviser) redirect("/besoins");
  const org = a.session.organizationId;
  const [departements, p] = await Promise.all([departementsPossibles(org), searchParams]);
  const choisi = departements.find((d) => d.id === p.departement)?.id;
  const liste = await tousLesBesoins(org, choisi);
  return (
    <>
      <EnTetePage titre="Tous les départements" sousTitre="Les besoins exprimés dans toute l'entreprise" />
      <form className="mb-4 flex flex-wrap gap-2">
        <select name="departement" defaultValue={choisi ?? ""} aria-label="Département sollicité" className={`${CLASSE_CHAMP_COMPACT} min-w-0 flex-1 sm:max-w-md`}>
          <option value="">Tous les départements</option>
          {departements.map((d) => (
            <option key={d.id} value={d.id}>
              {d.libelle}
            </option>
          ))}
        </select>
        <button type="submit" className="h-cible rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
          Filtrer
        </button>
      </form>
      {liste.length === 0 ? <EtatVide titre="Aucun besoin" message="Aucun formulaire ne correspond." /> : <ListeBesoins liste={liste} avecDemandeur />}
    </>
  );
}
