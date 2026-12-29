import type { Metadata } from "next";

import { ListePassations } from "@/components/activite-commerciale/passations";
import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage } from "@/components/ui/primitives";
import { accesActivite } from "@/modules/activite-commerciale/acces";
import { listerPassations } from "@/modules/activite-commerciale/requetes";

export const metadata: Metadata = { title: "Nouveaux chantiers" };

/** Côté travaux : les dossiers que les commerciaux passent, à accepter ou à faire compléter. */
export default async function PageNouveauxChantiers() {
  const a = await accesActivite();
  if (!a.consulterProjets) return <AccesRefuse droit="projet.consulter" />;
  const miennes = (p: { destinataireUserId: string }) => a.gererProjets || p.destinataireUserId === a.session.userId;
  const passations = (await listerPassations(a.session.organizationId)).filter(miennes);

  return (
    <>
      <EnTetePage titre="Nouveaux chantiers" sousTitre="Les affaires gagnées que les commerciaux vous confient : acceptez le dossier, le chantier s'ouvre" />
      <ListePassations
        passations={passations}
        peutRepondre={miennes}
        peutCompleter={() => false}
        voitMontant={a.gererProjets}
        conducteurs={[]}
        chantiers={[]}
        vide="Dès qu'un commercial vous confie une affaire gagnée, son dossier arrive ici et dans la cloche."
      />
    </>
  );
}
