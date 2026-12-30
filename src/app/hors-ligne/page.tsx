import type { Metadata } from "next";

import { EcranHorsLigne } from "@/components/hors-ligne/ecran";

export const metadata: Metadata = { title: "Hors ligne" };

/**
 * Écran hors ligne (`src/components/hors-ligne/ecran.tsx`).
 *
 * Sans session, rendu avec les réglages de l'installation (nom, devise) : le service worker le garde en cache et le sert
 * quand une page ne se charge pas faute de réseau. Son HTML ne porte aucune
 * donnée de l'entreprise ; tout se lit dans la base locale chiffrée.
 */
export const dynamic = "force-dynamic";

export default function PageHorsLigne() {
  return <EcranHorsLigne />;
}
