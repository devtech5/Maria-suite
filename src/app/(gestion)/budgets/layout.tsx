import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesBudgets } from "@/modules/budgets/acces";

export default async function LayoutBudgets({ children }: { children: React.ReactNode }) {
  if (!moduleOuvert("budgets")) return <ModuleEnPreparation cle="budgets" />;
  const { acteur, consulter } = await accesBudgets();
  if (!consulter) return <AccesRefuse droit="budgets.consulter" />;
  return (
    <>
      {acteur.comptabilite && (
        <SousNavigation
          entrees={[
            { href: "/budgets", libelle: "Budgets" },
            { href: "/budgets/depenses", libelle: "Dépenses par département" },
          ]}
        />
      )}
      {children}
    </>
  );
}
