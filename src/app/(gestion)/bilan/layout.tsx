import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesBilan } from "@/modules/bilan/acces";

export default async function LayoutBilan({ children }: { children: React.ReactNode }) {
  if (!moduleOuvert("bilan")) return <ModuleEnPreparation cle="bilan" />;
  const { consulter } = await accesBilan();
  return consulter ? children : <AccesRefuse droit="bilan.consulter" />;
}
