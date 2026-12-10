import type { IdentiteEntreprise } from "@/lib/identite";

import { PapierEnTete, PiedDocument } from "./entete-document";
import { montserrat } from "./feuille-a4";

/**
 * Papier à en-tête des pages qui s'impriment telles qu'elles s'affichent
 * (situation de travaux, rapport, note de calcul, règlement, liste des
 * présents) : invisible à l'écran, il apparaît en haut de la feuille
 * imprimée, avec le même logo, les mêmes coordonnées et le même filet que
 * les pièces A4 de `FeuilleA4`.
 */
export function EnTeteImpression({ identite }: { identite: IdentiteEntreprise }) {
  return (
    <div className={`${montserrat.className} mb-[6mm] hidden font-medium [print-color-adjust:exact] print:block`}>
      <PapierEnTete identite={identite} />
    </div>
  );
}

/** Le pied de page correspondant : devise, filet et identifiants légaux, en fin de document imprimé. */
export function PiedImpression({ identite }: { identite: IdentiteEntreprise }) {
  return (
    <div className={`${montserrat.className} hidden break-inside-avoid font-medium [print-color-adjust:exact] print:block`}>
      <PiedDocument identite={identite} />
    </div>
  );
}
