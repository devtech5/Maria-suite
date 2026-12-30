import { SousNavigation } from "@/components/coque/sous-navigation";
import { peut } from "@/lib/droits/garde";

const SECTIONS = [
  { href: "/entreprise", libelle: "Identité" },
  { href: "/entreprise/application", libelle: "Application" },
  { href: "/entreprise/pays", libelle: "Pays" },
];

export default async function LayoutEntreprise({ children }: LayoutProps<"/entreprise">) {
  return (
    <>
      {(await peut("organisation.parametres.gerer")) && <SousNavigation entrees={SECTIONS} />}
      {children}
    </>
  );
}
