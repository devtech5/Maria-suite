import { redirect } from "next/navigation";

/**
 * Ancienne adresse de l'aperçu, hors de l'application : le bon s'affiche
 * désormais dans la coque de gestion (`/tresorerie/caisse/commandes/[id]`),
 * qui s'efface à l'impression. Un lien gardé (favori, ancien onglet) y mène.
 */
export default async function AncienApercuCommandeInterne({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/tresorerie/caisse/commandes/${encodeURIComponent(id)}`);
}
