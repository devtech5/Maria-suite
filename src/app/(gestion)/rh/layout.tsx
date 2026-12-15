import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { lienRapports } from "@/lib/rapports/registre";
import { peut } from "@/lib/droits/garde";
import { moduleOuvert } from "@/lib/modules/garde";
import { accesPaie } from "@/modules/paie/acces";

/**
 * Le module s'appelle « Personnel », pas « RH & Paie » : il couvre deux
 * régimes de rémunération, et le second ne relève pas de la paie.
 *
 *   · Collaborateurs     — contrat, bulletin, CNPS, ITS
 *   · Intervenants — pointage, taux, bon de paiement
 *
 * La paie elle-même vit dans la Finance (`/paie`) : elle touche à l'argent.
 * Il reste ici le registre des bulletins de salaire, pour qui porte un droit
 * de paie, les contrats et attestations de travail, pour qui voit les
 * dossiers, l'organigramme et le tableau de bord RH.
 */
const SECTIONS = [
  { href: "/rh", libelle: "Collaborateurs" },
  { href: "/rh/tableau-de-bord", libelle: "Tableau de bord" },
  { href: "/rh/organigramme", libelle: "Organigramme" },
  { href: "/rh/documents", libelle: "Documents", dossier: true },
  { href: "/rh/intervenants", libelle: "Intervenants" },
  { href: "/rh/bulletins", libelle: "Bulletins de salaire", paie: true },
  { href: "/rh/contrats", libelle: "Contrats de travail", dossier: true },
  { href: "/rh/attestations", libelle: "Attestations de travail", dossier: true },
  { href: "/rh/services", libelle: "Services" },
  { href: "/rh/postes", libelle: "Postes" },
];

export default async function LayoutRh({
  children,
}: LayoutProps<"/rh">) {
  if (!moduleOuvert("personnes")) return <ModuleEnPreparation cle="personnes" />;

  if (!(await peut("personnes.consulter"))) return <AccesRefuse droit="personnes.consulter" />;
  // Le suivi des documents ne se montre qu'à qui voit les dossiers.
  const dossiers = (await peut("personnes.dossier.consulter")) || (await peut("personnes.dossier.gerer"));
  const paie = await accesPaie();
  const entrees = SECTIONS.filter((s) => (!s.dossier || dossiers) && (!s.paie || paie)).map(({ href, libelle }) => ({ href, libelle }));

  return (
    <>
      <SousNavigation entrees={entrees} rapports={await lienRapports("personnes")} />
      {children}
    </>
  );
}
