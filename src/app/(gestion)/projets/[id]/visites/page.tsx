import { and, eq, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { ListeVisites } from "@/components/visites/liste";
import { db } from "@/db";
import { projets } from "@/modules/projets/schema";
import { listerVisites } from "@/modules/projets/visites";
import { accesVisites } from "@/modules/projets/visites-acces";
import { estIdentifiant } from "@/modules/projets/visites-regles";

import { OngletsChantier } from "../onglets";

export const metadata: Metadata = { title: "Visites du projet" };

export default async function PageVisitesProjet({ params }: PageProps<"/projets/[id]/visites">) {
  const { id } = await params;
  if (!estIdentifiant(id)) notFound();
  const { session, acteur } = await accesVisites();
  const [projet] = await db
    .select({ code: projets.code, nom: projets.nom })
    .from(projets)
    .where(and(eq(projets.id, id), eq(projets.organizationId, session.organizationId), isNull(projets.deletedAt)));
  if (!projet) notFound();
  const visites = await listerVisites(session.organizationId, acteur, id);
  return (
    <>
      <p className="mb-2 text-sm">
        <Link href={`/projets/${id}`} className="text-marque-600 hover:underline">
          ← {projet.code} — {projet.nom}
        </Link>
      </p>
      <OngletsChantier projetId={id} actif="visites" />
      <EnTetePage
        titre="Rapports de visite"
        sousTitre={`Projet ${projet.code} — ${projet.nom}`}
        actions={
          <Link href={`/projets/visites/nouveau?projet=${id}`} className="h-cible inline-flex items-center rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700">
            Nouveau rapport
          </Link>
        }
      />
      {visites.length === 0 ? <EtatVide titre="Aucune visite rattachée" message="Les rapports de visite rattachés à ce projet apparaissent ici." /> : <ListeVisites visites={visites} />}
    </>
  );
}
