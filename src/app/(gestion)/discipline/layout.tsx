import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesDiscipline } from "@/modules/discipline/acces";
import { attendActeur, dossiersSuivis, mesDossiers } from "@/modules/discipline/requetes";

export default async function LayoutDiscipline({ children }: { children: React.ReactNode }) {
  if (!moduleOuvert("discipline")) return <ModuleEnPreparation cle="discipline" />;
  const a = await accesDiscipline();
  if (!a.utiliser) return <AccesRefuse droit="discipline.utiliser" />;
  const org = a.session.organizationId;
  const dossiers = [...(await mesDossiers(org, a.acteur)), ...(a.suit ? await dossiersSuivis(org, a.acteur) : [])];
  const attente = dossiers.filter((d) => attendActeur(a.acteur, d)).length;
  return (
    <>
      <SousNavigation
        entrees={[
          { href: "/discipline", libelle: attente ? `Dossiers · ${attente} à traiter` : "Dossiers" },
          { href: "/discipline/sanctions", libelle: "Fautes et sanctions" },
        ]}
      />
      {children}
    </>
  );
}
