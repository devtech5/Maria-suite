import type { ReactNode } from "react";

import type { IdentiteEntreprise } from "@/lib/identite";

import { PapierEnTete, PiedDocument } from "./entete-document";
import { montserrat } from "./feuille-a4";

/**
 * Papier à en-tête de tout écran de gestion imprimé tel qu'il s'affiche.
 *
 * Posé une seule fois, dans la coque (`(gestion)/layout.tsx`) : aucune page
 * n'a à y penser, et l'impression lancée au clavier le porte aussi. À l'écran
 * il ne change rien ; à l'impression, la page devient un tableau dont
 * l'en-tête et le pied se répètent sur chaque feuille (`.papier-*` dans
 * `globals.css`). Une page qui montre déjà une pièce sur `FeuilleA4` garde le
 * papier de sa pièce : celui-ci s'efface.
 */
export function PapierImpression({ identite, children }: { identite: IdentiteEntreprise; children: ReactNode }) {
  return (
    <div className="papier-feuille contents">
      <div className="papier-tete hidden">
        <div className="papier-rang">
          <div className={`papier-case ${montserrat.className} pb-[6mm] font-medium [print-color-adjust:exact] [&_img]:max-h-[24mm]`}>
            <PapierEnTete identite={identite} />
          </div>
        </div>
      </div>
      <div className="papier-corps contents">
        <div className="papier-rang contents">
          <div className="papier-case contents">{children}</div>
        </div>
      </div>
      <div className="papier-pied hidden">
        <div className="papier-rang">
          <div className={`papier-case ${montserrat.className} font-medium [print-color-adjust:exact]`}>
            <PiedDocument identite={identite} />
          </div>
        </div>
      </div>
    </div>
  );
}
