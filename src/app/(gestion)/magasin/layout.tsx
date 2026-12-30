import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesMagasin, bonsADecider } from "@/modules/magasin/acces";

export default async function LayoutMagasin({ children }: { children: React.ReactNode }) {
  if (!moduleOuvert("magasin")) return <ModuleEnPreparation cle="magasin" />;
  const a = await accesMagasin();
  if (!a.utiliser) return <AccesRefuse droit="magasin.utiliser" />;
  const attente = (await bonsADecider()).length;
  return (
    <>
      <SousNavigation
        entrees={[
          { href: "/magasin", libelle: "Récapitulatif" },
          { href: "/magasin/bons", libelle: attente ? `Bons (${attente} à accepter)` : "Bons" },
          { href: "/magasin/stock", libelle: "Stock" },
          { href: "/magasin/materiel", libelle: "Matériel prêté" },
          { href: "/magasin/sites", libelle: "Sites et magasiniers" },
        ]}
      />
      {children}
    </>
  );
}
