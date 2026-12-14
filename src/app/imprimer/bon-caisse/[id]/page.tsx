import { redirect } from "next/navigation";

/**
 * Ancienne adresse du bon de caisse imprimable, hors de l'application. Le bon
 * s'affiche désormais dans la coque de gestion : les liens déjà partagés ou
 * gardés en favori y mènent.
 */
export default async function AncienneImpressionBonCaisse({ params }: PageProps<"/imprimer/bon-caisse/[id]">) {
  const { id } = await params;
  redirect(`/tresorerie/caisse/bons/${encodeURIComponent(id)}`);
}
