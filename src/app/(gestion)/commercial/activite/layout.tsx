import { SousNavigation } from "@/components/coque/sous-navigation";

export default function LayoutActivite({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SousNavigation
        entrees={[
          { href: "/commercial/activite", libelle: "La semaine" },
          { href: "/commercial/activite/veille", libelle: "Veille chantiers" },
          { href: "/commercial/activite/rapports", libelle: "Rapports" },
          { href: "/commercial/activite/integration", libelle: "Intégration 90 jours" },
          { href: "/commercial/activite/passations", libelle: "Passation aux travaux" },
        ]}
      />
      {children}
    </>
  );
}
