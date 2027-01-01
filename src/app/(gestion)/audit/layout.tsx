import { ModuleEnPreparation } from "@/components/coque/module-en-preparation";
import { SousNavigation } from "@/components/coque/sous-navigation";
import { EtatVide } from "@/components/ui/primitives";
import { moduleOuvert } from "@/lib/modules/garde";
import { sessionAudit } from "@/modules/audit-interne/acces";
import { compteCorrections } from "@/modules/audit-interne/requetes";

/** Qui ne tient pas l'audit n'entre que pour les corrections qu'on lui a confiées. */
export default async function LayoutAudit({ children }: { children: React.ReactNode }) {
  if (!moduleOuvert("audit")) return <ModuleEnPreparation cle="audit" />;
  const { session, acteur } = await sessionAudit();
  const { total, ouvertes } = await compteCorrections(session.organizationId, acteur.userId, acteur.auditer);
  if (!acteur.auditer && total === 0) return <EtatVide titre="L'audit interne ne vous est pas ouvert" message="La PDG choisit les comptes qui le voient. Demandez-lui l'accès." />;
  const corrections = { href: "/audit/corrections", libelle: ouvertes ? `Corrections (${ouvertes})` : "Corrections" };
  return (
    <>
      <SousNavigation
        entrees={
          acteur.auditer
            ? [{ href: "/audit", libelle: "Constats" }, { href: "/audit/declarations", libelle: "Points à vérifier" }, corrections, { href: "/audit/historique", libelle: "Audits arrêtés" }]
            : [corrections]
        }
      />
      {children}
    </>
  );
}
