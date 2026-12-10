import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { DocumentDemandePermission } from "@/components/presences/document-demande-permission";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";

export const metadata: Metadata = { title: "Demande de permission" };

/**
 * Le formulaire VIERGE de demande de permission, sur papier à en-tête, pour
 * qui le remplit à la main : nature et motif à cocher, date et horaire,
 * décision, traitement du temps et visas. La demande remplie depuis
 * l'application est `/imprimer/demande-permission/[id]`.
 */
export default async function DemandePermissionVierge() {
  if (!moduleOuvert("presences")) notFound();
  const session = await exigerEntreprise();
  const droits = await droitsActifs();
  if (!droits.has("conges.demander") && !droits.has("conges.valider") && !droits.has("conges.permission.administrer")) return <AccesRefuse droit="conges.demander" />;
  const identite = await identiteEntreprise(session.organizationId);

  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href="/presences/permissions">Permissions</BoutonRetour>
        <BoutonImprimer />
      </div>
      <ApercuA4>
        <DocumentDemandePermission identite={identite} permission={null} />
      </ApercuA4>
    </main>
  );
}
