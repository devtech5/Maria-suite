import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesSupport } from "@/modules/support/acces";

export default async function LayoutSupport({ children }: { children: React.ReactNode }) {
  if (!moduleOuvert("support")) return <ModuleEnPreparation cle="support" />;
  const a = await accesSupport();
  if (!a.ecrire) return <AccesRefuse droit="support.utiliser" />;
  const entrees = [
    { href: "/support", libelle: "Mes retours" },
    ...(a.traiter ? [{ href: "/support/tous", libelle: "Toute l'entreprise" }] : []),
    ...(a.clients ? [{ href: "/support/clients", libelle: "Clients" }] : []),
  ];
  return (
    <>
      {entrees.length > 1 && <SousNavigation entrees={entrees} />}
      {children}
    </>
  );
}
