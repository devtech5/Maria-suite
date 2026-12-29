import type { Metadata } from "next";

import { PasserAuxTravaux } from "@/components/activite-commerciale/formulaires";
import { ListePassations } from "@/components/activite-commerciale/passations";
import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage } from "@/components/ui/primitives";
import { accesActivite } from "@/modules/activite-commerciale/acces";
import { affairesAPasser, conducteursPossibles, listerPassations, optionsJournal } from "@/modules/activite-commerciale/requetes";

export const metadata: Metadata = { title: "Passation aux travaux" };

/** Côté commercial : les affaires gagnées à passer aux travaux, et ce que les travaux en ont dit. */
export default async function PagePassations() {
  const a = await accesActivite();
  if (!a.affaires) return <AccesRefuse droit="commercial.prospection.planifier" />;
  const org = a.session.organizationId;
  const [gagnees, passations, conducteurs, { chantiers }] = await Promise.all([affairesAPasser(org), listerPassations(org), conducteursPossibles(org), optionsJournal(org)]);
  const aPasser = gagnees.filter((x) => a.voit(x));
  const voit = (p: (typeof passations)[number]) => a.voit({ commercialId: p.commercialId, creePar: p.affaireCreePar });

  return (
    <>
      <EnTetePage titre="Passation aux travaux" sousTitre="L'affaire gagnée change de mains avec un dossier complet : travaux vendus, délais promis, pièces" />
      {aPasser.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold">Affaires gagnées à passer aux travaux</h2>
          <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)]">
            {aPasser.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="font-semibold">{x.titre}</p>
                  <p className="text-[var(--encre-douce)]">
                    <span className="chiffres">{x.numero}</span> · {x.client}
                  </p>
                </div>
                <PasserAuxTravaux affaire={x} conducteurs={conducteurs} chantiers={chantiers} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <ListePassations
        passations={passations.filter(voit)}
        peutRepondre={() => false}
        peutCompleter={voit}
        voitMontant
        conducteurs={conducteurs}
        chantiers={chantiers}
        vide="Quand une affaire est gagnée, elle s'affiche ici pour être confiée au conducteur des travaux."
      />
    </>
  );
}
