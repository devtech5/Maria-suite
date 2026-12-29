import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesBesoins } from "@/modules/besoins/acces";
import { fileDe } from "@/modules/besoins/requetes";

export default async function LayoutBesoins({ children }: { children: React.ReactNode }) {
  if (!moduleOuvert("besoins")) return <ModuleEnPreparation cle="besoins" />;
  const a = await accesBesoins();
  if (!a.exprimer) return <AccesRefuse droit="besoins.exprimer" />;
  const attente = (await fileDe(a.session.organizationId, a.acteur)).flatMap((b) => b.lignes).filter((l) => l.statut === "a_traiter").length;
  return (
    <>
      <SousNavigation
        entrees={[
          { href: "/besoins", libelle: "Mes besoins" },
          { href: "/besoins/a-traiter", libelle: attente ? `À traiter (${attente})` : "À traiter" },
          ...(a.acteur.superviser ? [{ href: "/besoins/tous", libelle: "Tous les départements" }] : []),
        ]}
      />
      {children}
    </>
  );
}
