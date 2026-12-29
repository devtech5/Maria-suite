import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SaisieVisite } from "@/components/visites/saisie";
import { newId } from "@/lib/ids";
import { aujourdhuiLocal } from "@/modules/projets/journal";
import { choixVisite, visiteDe } from "@/modules/projets/visites";
import { accesVisites } from "@/modules/projets/visites-acces";
import { estIdentifiant, visiteVide } from "@/modules/projets/visites-regles";

export const metadata: Metadata = { title: "Nouveau rapport de visite" };

/** L'identifiant est dans l'adresse : recharger la page reprend le même rapport, gardé sur l'appareil. */
export default async function PageNouvelleVisite({ searchParams }: PageProps<"/projets/visites/nouveau">) {
  const { id, projet } = await searchParams;
  if (!estIdentifiant(id)) redirect(`/projets/visites/nouveau?id=${newId()}${estIdentifiant(projet) ? `&projet=${projet}` : ""}`);
  const { session, acteur } = await accesVisites();
  if (await visiteDe(session.organizationId, acteur, id)) redirect(`/projets/visites/${id}/modifier`);
  const choix = await choixVisite(session.organizationId);
  const jour = aujourdhuiLocal();
  const projetId = choix.projets.find((p) => p.id === projet)?.id ?? null;
  return <SaisieVisite key={id} id={id} version={null} initiales={{ ...visiteVide(jour), projetId }} choix={choix} aujourdhui={jour} />;
}
