import { SqueletteEcran } from "@/components/coque/squelette-ecran";

/**
 * Attente d'un écran de gestion : la coque reste, la page demandée s'ébauche
 * à l'instant du clic. Chaque module en a autant pour ses sous-pages.
 */
export default function Chargement() {
  return <SqueletteEcran />;
}
