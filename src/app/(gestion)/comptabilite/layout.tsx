import { AccesRefuse } from "@/components/coque/acces-refuse";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { lienRapports } from "@/lib/rapports/registre";
import { peut } from "@/lib/droits/garde";

/**
 * Cinq sections, plus « Dépenses et caisse », que la comptable ouvre chaque
 * jour (propriétaire, 30 décembre 2026). Elle ne fait que lire : bons et
 * mouvements se saisissent en Trésorerie. Le concurrent aligne vingt-sept
 * onglets, sur quatre lignes.
 *
 * Ce qui a été absorbé plutôt qu'ajouté : le grand livre, la balance et les
 * journaux sont des vues du même écran d'écritures, pas trois onglets ; le
 * lettrage et le rapprochement se font depuis le compte concerné ; les
 * clôtures mensuelle et annuelle sont deux états d'un même assistant.
 */
const SECTIONS = [
  { href: "/comptabilite", libelle: "Vue d'ensemble" },
  { href: "/comptabilite/fiches", libelle: "Dépenses et caisse" },
  { href: "/comptabilite/ecritures", libelle: "Écritures" },
  { href: "/comptabilite/chantiers", libelle: "Chantiers" },
  { href: "/comptabilite/etats", libelle: "États financiers" },
  { href: "/comptabilite/fiscalite", libelle: "Fiscalité" },
];

export default async function LayoutComptabilite({
  children,
}: LayoutProps<"/comptabilite">) {
  if (!(await peut("comptabilite.ecriture.consulter"))) return <AccesRefuse droit="comptabilite.ecriture.consulter" />;

  return (
    <>
      <SousNavigation entrees={SECTIONS} rapports={await lienRapports("comptabilite")} />
      {children}
    </>
  );
}
