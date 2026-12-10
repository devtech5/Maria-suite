import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesPaie } from "@/modules/paie/acces";

/**
 * La paie vit dans la Finance, hors du module Personnel : elle touche à
 * l'argent (bulletins, CNPS, impôt sur salaire, virements). Elle reste une
 * partie du module `personnes` — mêmes droits, même interrupteur —, mais
 * n'est ouverte qu'à qui porte au moins un droit de paie ; consulter le
 * personnel ne suffit plus.
 */
export default async function LayoutPaie({ children }: LayoutProps<"/paie">) {
  if (!moduleOuvert("personnes")) return <ModuleEnPreparation cle="personnes" />;
  if (!(await accesPaie())) return <AccesRefuse droit="personnes.paie.preparer" />;
  return <>{children}</>;
}
