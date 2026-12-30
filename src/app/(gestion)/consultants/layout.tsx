import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesConsultants } from "@/modules/consultants/acces";
import { recommandationsDe } from "@/modules/consultants/requetes";

/** Qui n'a pas le droit de voir les cabinets n'entre que pour les recommandations qu'on lui a confiées. */
export default async function LayoutConsultants({ children }: { children: React.ReactNode }) {
  if (!moduleOuvert("consultants")) return <ModuleEnPreparation cle="consultants" />;
  const { session, acteur } = await accesConsultants();
  const recommandations = await recommandationsDe(session.organizationId, acteur);
  if (!acteur.consulter && recommandations.length === 0) return <AccesRefuse droit="consultants.consulter" />;
  const ouvertes = recommandations.filter((r) => r.statut === "a_faire").length;
  return (
    <>
      <SousNavigation
        entrees={[
          ...(acteur.consulter ? [{ href: "/consultants", libelle: "Cabinets" }] : []),
          { href: "/consultants/recommandations", libelle: ouvertes ? `Recommandations (${ouvertes})` : "Recommandations" },
        ]}
      />
      {children}
    </>
  );
}
