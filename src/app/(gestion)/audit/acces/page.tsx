import type { Metadata } from "next";
import Link from "next/link";

import { ListeAcces } from "@/components/ui/liste-acces";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { comptesDecides } from "@/lib/droits/acces-pdg";
import { sessionAudit } from "@/modules/audit-interne/acces";
import { deciderAccesAudit } from "@/modules/audit-interne/actions";

export const metadata: Metadata = { title: "Qui voit l'audit interne" };

/** La PDG ouvre ou ferme l'audit à chaque compte. */
export default async function PageAccesAudit() {
  const { session, regler } = await sessionAudit();
  if (!regler) return <EtatVide titre="Réservé à la PDG" message="C'est elle qui choisit les comptes qui voient l'audit." />;
  const comptes = (await comptesDecides(session.organizationId, "audit")).map((c) => ({ ...c, verrouille: c.verrouille || c.userId === session.userId }));
  return (
    <>
      <Link href="/audit" className="mb-2 inline-block text-sm text-marque-600 hover:underline">
        ← Audit interne
      </Link>
      <EnTetePage titre="Qui voit l'audit interne" sousTitre="D'office : la PDG et l'administrateur. L'audit montre des salaires, des dépenses et des noms : ouvrez-le à qui en a besoin. Une personne à qui vous confiez une correction n'a pas besoin de cet accès." />
      <ListeAcces comptes={comptes} objet="l'audit" decider={deciderAccesAudit} />
    </>
  );
}
