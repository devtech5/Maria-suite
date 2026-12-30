import type { Metadata } from "next";

import { GestesNote, NouvelleNote } from "@/components/presences/notes-service";
import { EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { ajouterJours, jourLocal } from "@/modules/presences/calcul";
import { feriesEntre, reglagesDe } from "@/modules/presences/creation";
import { listerNotes } from "@/modules/presences/notes";
import { gestesNote, periodeNote, prepareNotes, STATUTS_NOTE } from "@/modules/presences/notes-regles";

export const metadata: Metadata = { title: "Notes de service" };

/** Les jours déclarés fériés par la direction : tout le monde lit les notes publiées, la direction les publie. */
export default async function PageNotes() {
  const session = await exigerEntreprise();
  const org = session.organizationId;
  const [droits, r] = await Promise.all([droitsActifs(), reglagesDe(org)]);
  const prepare = prepareNotes(droits);
  const aujourdhui = jourLocal(new Date(), r.fuseau);
  const [notes, feries] = await Promise.all([listerNotes(org, prepare), prepare ? feriesEntre(org, ajouterJours(aujourdhui, -45), ajouterJours(aujourdhui, 400)) : new Map<string, string>()]);
  const calendrier = { joursTravailles: r.joursTravailles, feries: [...feries.keys()], pays: r.pays };

  return (
    <>
      <EnTetePage
        titre="Notes de service"
        sousTitre="Une journée déclarée fériée et payée par la direction. Publiée, la note s'inscrit au registre, au planning et dans la paie, et tout le personnel est prévenu."
        actions={prepare ? <NouvelleNote jour={ajouterJours(aujourdhui, 1)} calendrier={calendrier} /> : undefined}
      />
      {notes.length === 0 ? (
        <EtatVide titre="Aucune note de service" message="Les jours déclarés fériés par la direction apparaîtront ici." />
      ) : (
        <ul className="divide-y divide-[var(--filet)] rounded-xl border border-[var(--filet)] bg-[var(--surface)]">
          {notes.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5">
              <div className="min-w-0 flex-1 basis-60">
                <p className="text-sm font-semibold" translate="no">
                  {n.objet}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--encre-faible)]">
                  <Pastille ton={STATUTS_NOTE[n.statut].ton}>{STATUTS_NOTE[n.statut].libelle}</Pastille>
                  <span>{[n.numero, periodeNote(n.du, n.au), n.publieePar ? `publiée par ${n.publieePar}` : n.preparePar && `préparée par ${n.preparePar}`].filter(Boolean).join(" · ")}</span>
                </p>
                {n.motifAnnulation && <p className="mt-1 text-xs text-[var(--encre-faible)]">Motif : {n.motifAnnulation}</p>}
              </div>
              <GestesNote id={n.id} saisie={{ du: n.du, au: n.au, libelle: n.libelle, objet: n.objet, corps: n.corps }} gestes={gestesNote(n.statut, droits)} calendrier={calendrier} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
