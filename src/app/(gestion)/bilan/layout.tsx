import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { EtatVide } from "@/components/ui/primitives";
import { moduleOuvert } from "@/lib/modules/garde";
import { sessionBilan } from "@/modules/bilan/acces";

export default async function LayoutBilan({ children }: { children: React.ReactNode }) {
  if (!moduleOuvert("bilan")) return <ModuleEnPreparation cle="bilan" />;
  const { consulter } = await sessionBilan();
  return consulter ? children : <EtatVide titre="Le bilan ne vous est pas ouvert" message="La PDG choisit les comptes qui le voient. Demandez-lui l'accès." />;
}
