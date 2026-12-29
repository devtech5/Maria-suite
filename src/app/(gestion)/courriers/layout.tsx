import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesCourriers } from "@/modules/courriers/acces";
import { nombreARecevoir } from "@/modules/courriers/donnees";

export default async function LayoutCourriers({ children }: { children: React.ReactNode }) {
  if (!moduleOuvert("courrier")) return <ModuleEnPreparation cle="courrier" />;
  const a = await accesCourriers();
  if (!a.rediger) return <AccesRefuse droit="courrier.rediger" />;
  const attente = await nombreARecevoir(a.session.organizationId, a.acteur);
  return (
    <>
      <SousNavigation
        entrees={[
          { href: "/courriers", libelle: "Mes courriers" },
          { href: "/courriers/recus", libelle: attente ? `Reçus (${attente})` : "Reçus" },
          ...(a.voitTout ? [{ href: "/courriers/tous", libelle: "Tous les courriers" }] : []),
        ]}
      />
      {children}
    </>
  );
}
