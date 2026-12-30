import { SousNavigation } from "@/components/coque/sous-navigation";
import { peut } from "@/lib/droits/garde";
import { fneDisponible } from "@/modules/fne/service";

const SECTIONS = [
  { href: "/entreprise", libelle: "Identité" },
  { href: "/entreprise/application", libelle: "Application" },
  { href: "/entreprise/regles", libelle: "Règles" },
  { href: "/entreprise/pays", libelle: "Pays" },
  { href: "/entreprise/mises-a-jour", libelle: "Mises à jour" },
];

export default async function LayoutEntreprise({ children }: LayoutProps<"/entreprise">) {
  return (
    <>
      {(await peut("organisation.parametres.gerer")) && <SousNavigation entrees={fneDisponible() ? [...SECTIONS, { href: "/entreprise/fne", libelle: "FNE" }] : SECTIONS} />}
      {children}
    </>
  );
}
