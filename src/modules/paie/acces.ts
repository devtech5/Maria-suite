import "server-only";

import type { Droit } from "@/lib/droits/catalogue";
import { peut } from "@/lib/droits/garde";

/** Les droits qui ouvrent la paie et les bulletins : un seul suffit. */
export const DROITS_PAIE: readonly Droit[] = ["personnes.paie.preparer", "personnes.paie.valider", "personnes.paie.payer", "personnes.paie.administrer"];

/** Vrai si la session porte au moins un droit de paie. */
export async function accesPaie(): Promise<boolean> {
  const accordes = await Promise.all(DROITS_PAIE.map((d) => peut(d)));
  return accordes.some(Boolean);
}
