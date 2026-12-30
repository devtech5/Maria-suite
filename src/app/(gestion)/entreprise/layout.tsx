import { SousNavigation } from "@/components/coque/sous-navigation";
import { peut } from "@/lib/droits/garde";

const SECTIONS = [
  { href: "/entreprise", libelle: "Identité et documents" },
  { href: "/entreprise/application", libelle: "Application et accès" },
  { href: "/entreprise/pays", libelle: "Pays et monnaie" },
];

export default async function LayoutEntreprise({ children }: LayoutProps<"/entreprise">) {
  return (
    <>
      {(await peut("organisation.parametres.gerer")) && <SousNavigation entrees={SECTIONS} />}
      {children}
    </>
  );
}
