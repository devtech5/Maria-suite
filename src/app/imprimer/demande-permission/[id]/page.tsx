import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ApercuA4 } from "@/components/impression/feuille-a4";
import { DocumentDemandePermission } from "@/components/presences/document-demande-permission";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { exigerEntreprise } from "@/lib/auth/dal";
import { equipeDe } from "@/modules/personnes/equipe";
import { droitsActifs } from "@/lib/droits/garde";
import { identiteEntreprise } from "@/lib/identite";
import { moduleOuvert } from "@/lib/modules/garde";
import { permissionAImprimer } from "@/modules/presences/requetes";
import { BarreVisas } from "@/components/signatures/barre-visas";
import { attenduSur, visasDeFiche } from "@/modules/documents/visas/ecran";
import { fichePermission } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";

export const metadata: Metadata = { title: "Demande de permission" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Une demande de permission saisie dans l'application, imprimée sur papier à
 * en-tête pour être signée : le salarié imprime la sienne, le valideur
 * (`conges.valider`) ou qui administre les permissions
 * (`conges.permission.administrer`) celle de tout salarié.
 */
export default async function DemandePermissionImprimee({ params }: { params: Promise<{ id: string }> }) {
  if (!moduleOuvert("presences")) notFound();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const org = session.organizationId;
  const [droits, permission] = await Promise.all([droitsActifs(), permissionAImprimer(org, id)]);
  if (!permission) notFound();
  const visee = fichePermission(await titulairesVisas(org), permission);
  const sienne = permission.salarieUserId === session.userId;
  if (!droits.has("conges.valider") && !droits.has("conges.permission.administrer") && !(sienne && droits.has("conges.demander")) && !(await equipeDe(org, session.userId)).fiches.has(permission.employeeId) && !(await attenduSur(visee))) return <AccesRefuse droit="conges.valider" />;
  const identite = await identiteEntreprise(org);

  const etat = await visasDeFiche(visee);
  return (
    <main className="min-h-dvh bg-[var(--fond)] py-6 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3 px-4 print:hidden">
        <BoutonRetour href="/presences/permissions">Permissions</BoutonRetour>
        <BoutonImprimer />
      </div>
      <div className="px-4 print:hidden">
        <BarreVisas etat={etat} />
      </div>
      <ApercuA4>
        <DocumentDemandePermission identite={identite} permission={permission} cases={etat.cases} />
      </ApercuA4>
    </main>
  );
}
