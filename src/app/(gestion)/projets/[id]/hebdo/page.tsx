import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ChiffresSemaine } from "@/components/technicien/chiffres-hebdo";
import { SaisieHebdo, ViserHebdo } from "@/components/technicien/formulaires";
import { Pastille } from "@/components/ui/primitives";
import { fmtDateIso, fmtPeriode } from "@/lib/format";
import { finSemaine, lundiDe } from "@/modules/activite-commerciale/regles";
import { aujourdhuiPour } from "@/modules/crm/requetes";
import { chantierOuvert } from "@/modules/projets/journal";
import { accesChantier } from "@/modules/projets/journal-acces";
import { ajouterJours, estJour } from "@/modules/taches/rapports-regles";
import { LIBELLE_STATUT_HEBDO } from "@/modules/technicien/regles";
import { chiffresHebdo, hebdosDuProjet } from "@/modules/technicien/requetes";

import { EnTeteChantier, LIEN_BOUTON } from "../entete";

export const metadata: Metadata = { title: "Rapport hebdomadaire de chantier" };

export default async function PageHebdo({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ semaine?: string }> }) {
  const { id } = await params;
  const a = await accesChantier(id);
  if (!a || !a.voir) notFound();
  const org = a.session.organizationId;
  const [{ semaine }, aujourdhui, rapports] = await Promise.all([searchParams, aujourdhuiPour(org), hebdosDuProjet(org, id)]);
  const courante = lundiDe(aujourdhui);
  const lundi = estJour(semaine) && lundiDe(semaine) <= courante ? lundiDe(semaine) : courante;
  const r = rapports.find((x) => x.semaine === lundi) ?? null;
  const fige = r !== null && r.statut !== "brouillon" ? r.chiffres : null;
  const ecrire = chantierOuvert(a.projet.statut) && a.rediger && r?.statut !== "vu";
  const corriger = ecrire && (r?.statut !== "transmis" || r.redigeParUserId === a.session.userId);
  const chiffres = fige ?? (await chiffresHebdo(org, id, lundi, aujourdhui));
  const transmis = rapports.filter((x) => x.statut !== "brouillon");

  return (
    <>
      <EnTeteChantier
        projet={a.projet}
        titre="Rapport hebdomadaire"
        actif="hebdo"
        actions={
          fige && (
            <>
              <Link href={`/imprimer/hebdo-chantier/${id}?semaine=${lundi}`} className={LIEN_BOUTON}>
                Imprimer
              </Link>
              {a.valider && r?.statut === "transmis" && r.redigeParUserId !== a.session.userId && <ViserHebdo projetId={id} lundi={lundi} />}
            </>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <Link href={`/projets/${id}/hebdo?semaine=${ajouterJours(lundi, -7)}`} aria-label="Semaine précédente" className={LIEN_BOUTON}>
          ←
        </Link>
        {lundi < courante && (
          <Link href={`/projets/${id}/hebdo?semaine=${ajouterJours(lundi, 7)}`} aria-label="Semaine suivante" className={LIEN_BOUTON}>
            →
          </Link>
        )}
        <span className="font-semibold">Semaine {fmtPeriode(lundi, finSemaine(lundi))}</span>
        {r && r.statut !== "brouillon" && (
          <Pastille ton={r.statut === "vu" ? "valide" : "marque"}>
            {r.numero} · {LIBELLE_STATUT_HEBDO[r.statut]}
          </Pastille>
        )}
      </div>
      <ChiffresSemaine c={chiffres} />
      <p className="my-3 text-xs text-[var(--encre-faible)]">
        {fige ? "Chiffres figés à la transmission." : "Ces chiffres viennent des fiches journalières et des contrôles. Ils se figent quand vous transmettez."}
      </p>
      {corriger ? (
        <SaisieHebdo key={lundi} projetId={id} lundi={lundi} transmis={r?.statut === "transmis"} valeurs={{ bilan: r?.bilan ?? null, difficultes: r?.difficultes ?? null, besoins: r?.besoins ?? null, semaineProchaine: r?.semaineProchaine ?? null }} />
      ) : (
        r && (
          <dl className="grid gap-4 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 text-sm shadow-sm lg:grid-cols-2">
            {(
              [
                ["Bilan de la semaine", r.bilan],
                ["Difficultés", r.difficultes],
                ["Besoins et approvisionnements", r.besoins],
                ["Semaine prochaine", r.semaineProchaine],
                [`Vu par ${r.vuPar ?? "le responsable"}`, r.statut === "vu" ? (r.commentaire ?? "Sans commentaire") : null],
              ] as const
            ).map(([l, v]) =>
              v ? (
                <div key={l}>
                  <dt className="font-semibold">{l}</dt>
                  <dd className="whitespace-pre-line">{v}</dd>
                </div>
              ) : null,
            )}
          </dl>
        )
      )}
      {transmis.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 text-sm font-semibold">Rapports transmis</h2>
          <ul className="flex flex-wrap gap-2">
            {transmis.map((x) => (
              <li key={x.id}>
                <Link href={`/projets/${id}/hebdo?semaine=${x.semaine}`} className="inline-block rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 py-1.5 text-sm hover:bg-[var(--surface-creuse)]">
                  {x.numero} · {fmtDateIso(x.semaine)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
