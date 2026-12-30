import type { Metadata } from "next";
import Link from "next/link";

import { Filtres } from "@/components/magasin/filtres";
import { BoutonsBon, LIEN_SECONDAIRE, ListeBons } from "@/components/magasin/listes";
import { EnTetePage } from "@/components/ui/primitives";
import { accesMagasin } from "@/modules/magasin/acces";
import { LIBELLE_SENS, LIBELLE_STATUT, estSens, estStatut } from "@/modules/magasin/regles";
import { bonsDe, nomComplet } from "@/modules/magasin/requetes";

export const metadata: Metadata = { title: "Bons de magasin" };

const options = (o: Record<string, string>) => Object.entries(o).map(([valeur, libelle]) => ({ valeur, libelle }));

export default async function PageBons({ searchParams }: { searchParams: Promise<{ sens?: string; statut?: string; site?: string }> }) {
  const f = await searchParams;
  const a = await accesMagasin();
  const bons = await bonsDe(a.org, a.siteIds, { sens: estSens(f.sens) ? f.sens : undefined, statut: estStatut(f.statut) ? f.statut : undefined, siteId: f.site || undefined });
  return (
    <>
      <EnTetePage
        titre="Bons d'entrée et de sortie"
        sousTitre="Le stock ne bouge qu'une fois le bon accepté par une autre personne que son auteur"
        actions={
          <>
            {/* Une fiche vierge, pour le site sans réseau : on la recopie ensuite. */}
            <Link href="/imprimer/bon-magasin?sens=entree" className={LIEN_SECONDAIRE}>
              Fiches vierges
            </Link>
            {a.sites.some((s) => s.actif) && <BoutonsBon site={f.site} />}
          </>
        }
      />
      <Filtres
        filtres={[
          { nom: "sens", libelle: "Entrées et sorties", options: options(LIBELLE_SENS) },
          { nom: "statut", libelle: "Tous les états", options: options(LIBELLE_STATUT) },
          { nom: "site", libelle: "Tous les sites", options: a.sites.map((s) => ({ valeur: s.id, libelle: nomComplet(s) })) },
        ]}
      />
      <ListeBons bons={bons} sites={new Map(a.sites.map((s) => [s.id, nomComplet(s)]))} vide="Aucun bon ne répond à ces critères." />
    </>
  );
}
