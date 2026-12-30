import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { peut } from "@/lib/droits/garde";
import { lienRapports } from "@/lib/rapports/registre";
import { moduleOuvert } from "@/lib/modules/garde";
import { deLaDirection } from "@/lib/reglages";

const SECTIONS = [
  { href: "/planning", libelle: "Planning commun" },
  { href: "/planning/moi", libelle: "Mon planning" },
  { href: "/planning/agenda", get libelle() { return `Agenda ${deLaDirection()}`; } },
  { href: "/planning/departements", libelle: "Départements" },
  { href: "/planning/horaires", libelle: "Horaires et semaine type" },
];

export default async function LayoutPlanning({ children }: LayoutProps<"/planning">) {
  if (!moduleOuvert("planning")) return <ModuleEnPreparation cle="planning" />;
  if (!(await peut("planning.utiliser"))) return <AccesRefuse droit="planning.utiliser" />;

  return (
    <>
      <SousNavigation entrees={SECTIONS} rapports={await lienRapports("planning")} />
      {children}
    </>
  );
}
