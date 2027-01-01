import type { Metadata } from "next";
import Link from "next/link";

import { ListeAcces } from "@/components/ui/liste-acces";
import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { comptesBilan, sessionBilan } from "@/modules/bilan/acces";
import { deciderAcces } from "@/modules/bilan/actions";

export const metadata: Metadata = { title: "Qui voit le bilan" };

/** La PDG ouvre ou ferme le bilan à chaque compte. */
export default async function PageAccesBilan() {
  const { session, regler } = await sessionBilan();
  if (!regler) return <EtatVide titre="Réservé à la PDG" message="C'est elle qui choisit les comptes qui voient le bilan." />;
  const comptes = (await comptesBilan(session.organizationId)).map((c) => ({ ...c, verrouille: c.verrouille || c.userId === session.userId }));
  return (
    <>
      <Link href="/bilan" className="mb-2 inline-block text-sm text-marque-600 hover:underline">
        ← Bilan
      </Link>
      <EnTetePage
        titre="Qui voit le bilan"
        sousTitre="D'office : la PDG, ses associés et l'administrateur. Vous ouvrez ou fermez le module à chaque compte, et votre choix passe avant son rôle."
      />
      <ListeAcces comptes={comptes} objet="le bilan" decider={deciderAcces} />
    </>
  );
}
