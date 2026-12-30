import { and, count, eq, isNull, notInArray } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { GenerateurDqe } from "@/components/projets/generateur";
import { EnTetePage } from "@/components/ui/primitives";
import { db } from "@/db";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { postesDqe } from "@/modules/projets/dqe-schema";
import { prixBibliotheque } from "@/modules/projets/generateur";
import { projets } from "@/modules/projets/schema";
import { prixDepartDisponibles } from "@/modules/projets/generateur-regles";

export const metadata: Metadata = { title: "Générateur de devis" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Générateur de DQE : un devis de départ en quelques secondes, versé dans le DQE d'un projet. */
export default async function PageGenerateur({ searchParams }: PageProps<"/projets/generateur">) {
  const session = await exigerEntreprise();
  if (!(await peut("projet.dqe.gerer"))) return <AccesRefuse droit="projet.dqe.gerer" />;
  if (!prixDepartDisponibles()) redirect("/projets/ouvrages");
  const { projet } = await searchParams;
  const [liste, nbPostes, prix, gererOuvrages] = await Promise.all([
    db
      .select({ id: projets.id, code: projets.code, nom: projets.nom })
      .from(projets)
      .where(and(eq(projets.organizationId, session.organizationId), isNull(projets.deletedAt), notInArray(projets.statut, ["termine", "annule"])))
      .orderBy(projets.code),
    db
      .select({ projetId: postesDqe.projetId, n: count() })
      .from(postesDqe)
      .where(and(eq(postesDqe.organizationId, session.organizationId), isNull(postesDqe.deletedAt)))
      .groupBy(postesDqe.projetId),
    prixBibliotheque(session.organizationId),
    peut("projet.ouvrages.gerer"),
  ]);
  const postes = new Map(nbPostes.map((n) => [n.projetId, Number(n.n)]));
  const initial = typeof projet === "string" && UUID.test(projet) && liste.some((p) => p.id === projet) ? projet : null;
  return (
    <>
      <EnTetePage
        titre="Générateur de devis"
        sousTitre="Type de bâtiment, surface, niveaux et finition : un DQE de départ chiffré lot par lot, versé dans le projet pour être relu et transformé en devis."
      />
      <GenerateurDqe
        projets={liste.map((p) => ({ id: p.id, libelle: `${p.code} — ${p.nom}`, postes: postes.get(p.id) ?? 0 }))}
        prix={[...prix.entries()]}
        projetInitial={initial}
        gererOuvrages={gererOuvrages}
      />
    </>
  );
}
