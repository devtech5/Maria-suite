import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { moduleOuvert } from "@/lib/modules/garde";
import { subordonnesDe } from "@/modules/taches/rapports";

/**
 * Tâches. Chacun y tient sa liste et rédige son rapport du jour ; le suivi
 * des rapports s'ouvre à qui suit les rapports et au supérieur qui a une
 * équipe dans l'organigramme. « Évaluations » : le classement et les
 * évaluations pour qui évalue, ses évaluations publiées pour chacun.
 */
export default async function LayoutTaches({ children }: LayoutProps<"/taches">) {
  if (!moduleOuvert("taches")) return <ModuleEnPreparation cle="taches" />;
  const droits = await droitsActifs();
  if (!droits.has("taches.consulter")) return <AccesRefuse droit="taches.consulter" />;
  const session = await exigerEntreprise();
  const equipe = droits.has("taches.rapport.suivre") || (await subordonnesDe(session.organizationId, session.userId)).size > 0;

  const entrees = [
    { href: "/taches", libelle: "Tâches" },
    ...(droits.has("taches.executer") ? [{ href: "/taches/recurrentes", libelle: "Tâches répétées" }] : []),
    ...(droits.has("taches.executer") ? [{ href: "/taches/rapport", libelle: "Mon rapport du jour" }] : []),
    ...(equipe ? [{ href: "/taches/rapports", libelle: "Suivi des rapports" }] : []),
    { href: "/taches/evaluations", libelle: droits.has("taches.evaluer") ? "Évaluations" : "Mes évaluations" },
  ];

  return (
    <>
      {entrees.length > 1 && <SousNavigation entrees={entrees} />}
      {children}
    </>
  );
}
