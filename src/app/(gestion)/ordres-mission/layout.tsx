import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesOrdres } from "@/modules/ordres-mission/acces";

export default async function LayoutOrdresMission({ children }: { children: React.ReactNode }) {
  if (!moduleOuvert("missions")) return <ModuleEnPreparation cle="missions" />;
  const { acteur, consulter } = await accesOrdres();
  if (!consulter) return <AccesRefuse droit="missions.ordre.emettre" />;
  return (
    <>
      {acteur.valider && (
        <SousNavigation
          entrees={[
            { href: "/ordres-mission", libelle: "Ordres de mission" },
            { href: "/ordres-mission/departements", libelle: "Départements" },
          ]}
        />
      )}
      {children}
    </>
  );
}
