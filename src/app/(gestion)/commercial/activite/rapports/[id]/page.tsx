import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { JaugesObjectifs, TableauResultats } from "@/components/activite-commerciale/chiffres";
import { ViserRapport } from "@/components/activite-commerciale/formulaires";
import { BoutonRetour } from "@/components/ui/bouton-retour";
import { EnTetePage, Pastille } from "@/components/ui/primitives";
import { fmtPeriode } from "@/lib/format";
import { accesActivite } from "@/modules/activite-commerciale/acces";
import { CHIFFRES_VIDES, LIBELLE_STATUT_RAPPORT, OBJECTIFS_DEPART, finSemaine } from "@/modules/activite-commerciale/regles";
import { rapportParId } from "@/modules/activite-commerciale/requetes";

export const metadata: Metadata = { title: "Rapport commercial" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Abidjan" });

export default async function PageRapport({ params }: PageProps<"/commercial/activite/rapports/[id]">) {
  const { id } = await params;
  const a = await accesActivite();
  const r = UUID.test(id) ? await rapportParId(a.session.organizationId, id) : null;
  if (!r || r.statut === "brouillon" || !(a.superviser || (a.monCommercialId !== null && r.commercialId === a.monCommercialId))) notFound();
  const sien = r.commercialUserId === a.session.userId;

  return (
    <>
      <div className="mb-3">
        <BoutonRetour href="/commercial/activite/rapports">Rapports</BoutonRetour>
      </div>
      <EnTetePage
        titre={`Rapport de ${r.commercial}`}
        sousTitre={`${r.numero} · semaine ${fmtPeriode(r.semaine, finSemaine(r.semaine))}`}
        actions={
          <>
            <Link href={`/imprimer/rapport-commercial/${r.id}`} className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
              Imprimer
            </Link>
            {a.superviser && !sien && r.statut === "transmis" && <ViserRapport id={r.id} />}
          </>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-2 text-sm text-[var(--encre-douce)]">
        <Pastille ton={r.statut === "vu" ? "valide" : "alerte"}>{LIBELLE_STATUT_RAPPORT[r.statut]}</Pastille>
        {r.aTemps === false && <Pastille ton="danger">Transmis en retard</Pastille>}
        {r.transmisLe && <span>Transmis le {LE.format(r.transmisLe)}</span>}
      </div>
      <div className="space-y-6">
        <JaugesObjectifs chiffres={{ ...CHIFFRES_VIDES, ...r.chiffres }} objectifs={{ ...OBJECTIFS_DEPART, ...r.objectifs }} />
        <TableauResultats chiffres={{ ...CHIFFRES_VIDES, ...r.chiffres }} />
        {(
          [
            ["Faits marquants", r.faitsMarquants],
            ["Difficultés, besoins d'appui", r.difficultes],
            ["Semaine prochaine", r.semaineProchaine],
          ] as const
        ).map(([titre, texte]) =>
          texte ? (
            <section key={titre}>
              <h2 className="mb-1 text-sm font-semibold">{titre}</h2>
              <p className="max-w-3xl whitespace-pre-line text-sm">{texte}</p>
            </section>
          ) : null,
        )}
        {r.statut === "vu" && (
          <section className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4">
            <h2 className="text-sm font-semibold">
              Vu par {r.vuPar ?? "la Gérance"}
              {r.vuLe && <span className="font-normal text-[var(--encre-douce)]"> le {LE.format(r.vuLe)}</span>}
            </h2>
            {r.commentaire && <p className="mt-1 whitespace-pre-line text-sm">{r.commentaire}</p>}
          </section>
        )}
      </div>
    </>
  );
}
