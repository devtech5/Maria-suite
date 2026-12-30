import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { lienRapports } from "@/lib/rapports/registre";
import { peut } from "@/lib/droits/garde";
import { moduleOuvert } from "@/lib/modules/garde";
import { prixDepartDisponibles } from "@/modules/projets/generateur-regles";

const SECTIONS = [
  { href: "/projets", libelle: "Projets" },
  { href: "/projets/passations", libelle: "Nouveaux chantiers" },
  { href: "/projets/visites", libelle: "Rapports de visite" },
  { href: "/projets/technicien", libelle: "Espace technicien" },
  { href: "/projets/suivi", libelle: "Suivi des travaux" },
  { href: "/projets/journal", libelle: "Journal de chantier" },
  { href: "/projets/depenses", libelle: "Dépenses" },
  { href: "/projets/ouvrages", libelle: "Bibliothèque d'ouvrages" },
  { href: "/projets/generateur", libelle: "Générateur de devis" },
];

export default async function LayoutProjets({ children }: LayoutProps<"/projets">) {
  if (!moduleOuvert("projet")) return <ModuleEnPreparation cle="projet" />;

  if (!(await peut("projet.consulter"))) return <AccesRefuse droit="projet.consulter" />;

  return (
    <>
      <SousNavigation entrees={prixDepartDisponibles() ? SECTIONS : SECTIONS.filter((s) => s.href !== "/projets/generateur")} rapports={await lienRapports("projet")} />
      {children}
    </>
  );
}
