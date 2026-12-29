import type { Metadata } from "next";
import Link from "next/link";

import { JaugesObjectifs, TableauResultats } from "@/components/activite-commerciale/chiffres";
import { SaisieRapport } from "@/components/activite-commerciale/formulaires";
import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage, EtatVide, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmt, fmtDateIso, fmtPeriode } from "@/lib/format";
import { accesActivite } from "@/modules/activite-commerciale/acces";
import { LIBELLE_STATUT_RAPPORT, dansLesTemps, finSemaine, lundiDe } from "@/modules/activite-commerciale/regles";
import { chiffresSemaine, commerciauxSuivis, objectifsDe, rapportDeLaSemaine, rapportsTransmis } from "@/modules/activite-commerciale/requetes";
import { maintenantPour } from "@/modules/taches/rapports";
import { ajouterJours, estJour } from "@/modules/taches/rapports-regles";

export const metadata: Metadata = { title: "Rapports commerciaux" };

/** Le rapport hebdomadaire à la Gérance : celui de la semaine à compléter, puis tous ceux déjà transmis. */
export default async function PageRapports({ searchParams }: PageProps<"/commercial/activite/rapports">) {
  const a = await accesActivite();
  if (!a.affaires) return <AccesRefuse droit="commercial.prospection.planifier" />;
  const org = a.session.organizationId;
  const [demande, instant, equipe] = await Promise.all([searchParams, maintenantPour(org), commerciauxSuivis(org)]);
  const courante = lundiDe(instant.jour);
  const precedente = ajouterJours(courante, -7);
  const lundi = estJour(demande.semaine) && lundiDe(demande.semaine) === precedente ? precedente : courante;
  const moi = equipe.find((c) => c.id === a.monCommercialId) ?? null;
  const [transmis, mien] = await Promise.all([
    a.superviser ? rapportsTransmis(org, null) : a.monCommercialId ? rapportsTransmis(org, a.monCommercialId) : [],
    moi ? Promise.all([rapportDeLaSemaine(org, moi.id, lundi), chiffresSemaine(org, moi, lundi), objectifsDe(org, moi.id, lundi)]) : null,
  ]);
  const rendus = new Set(transmis.filter((r) => r.semaine === courante).map((r) => r.commercialId));
  const manquants = a.superviser ? equipe.filter((c) => !rendus.has(c.id)) : [];
  const aTemps = dansLesTemps(lundi, instant);

  return (
    <>
      <EnTetePage titre="Rapports commerciaux" sousTitre="Chaque semaine, à la Gérance, avant le vendredi 16 h 30" />

      {moi && mien && (
        <section className="mb-8 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">Votre rapport, semaine {fmtPeriode(lundi, finSemaine(lundi))}</h2>
            {mien[0] && mien[0].statut !== "brouillon" ? (
              <Pastille ton="valide">{LIBELLE_STATUT_RAPPORT[mien[0].statut]}</Pastille>
            ) : (
              <Pastille ton={aTemps ? "alerte" : "danger"}>{aTemps ? "À transmettre" : "En retard"}</Pastille>
            )}
            <Link href={lundi === courante ? `/commercial/activite/rapports?semaine=${precedente}` : "/commercial/activite/rapports"} className="ml-auto text-sm font-semibold text-marque-600 hover:underline">
              {lundi === courante ? "Semaine précédente" : "Cette semaine"}
            </Link>
          </div>
          {mien[0]?.statut === "vu" ? (
            <p className="text-sm">
              La Gérance l&apos;a vu.{" "}
              <Link href={`/commercial/activite/rapports/${mien[0].id}`} className="font-semibold text-marque-600 hover:underline">
                Ouvrir le rapport
              </Link>
            </p>
          ) : (
            <>
              <JaugesObjectifs chiffres={mien[1]} objectifs={mien[2].objectifs} />
              <TableauResultats chiffres={mien[1]} />
              <p className="text-xs text-[var(--encre-faible)]">Ces chiffres viennent de votre journal, de vos affaires et de vos devis. Ils se figent quand vous transmettez.</p>
              <div className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
                <SaisieRapport
                  key={lundi}
                  lundi={lundi}
                  transmis={mien[0]?.statut === "transmis"}
                  valeurs={{ faitsMarquants: mien[0]?.faitsMarquants ?? null, difficultes: mien[0]?.difficultes ?? null, semaineProchaine: mien[0]?.semaineProchaine ?? null }}
                />
              </div>
            </>
          )}
        </section>
      )}

      {!moi && !a.superviser && (
        <EtatVide titre="Votre compte n'est lié à aucun commercial" message="Demandez à la direction de vous enregistrer dans « Commercial », lié à votre compte, pour transmettre vos rapports." />
      )}

      {manquants.length > 0 && (
        <p className="mb-4 rounded-xl border border-[var(--filet)] bg-[var(--surface)] px-4 py-3 text-sm">
          <span className="font-semibold">Pas encore transmis cette semaine :</span> {manquants.map((c) => c.nom).join(", ")}
        </p>
      )}

      {(a.superviser || moi) && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">Rapports transmis</h2>
          {transmis.length === 0 ? (
            <EtatVide titre="Aucun rapport transmis" message="Les rapports de chaque semaine se rangent ici, avec leurs chiffres figés." />
          ) : (
            <Tableau>
              <thead>
                <tr>
                  <Th>Rapport</Th>
                  <Th>Commercial</Th>
                  <Th>Semaine du</Th>
                  <Th aligne="droite">Visites</Th>
                  <Th aligne="droite">Rendez-vous</Th>
                  <Th aligne="droite">Devis</Th>
                  <Th aligne="droite">Gagné</Th>
                  <Th>État</Th>
                </tr>
              </thead>
              <tbody>
                {transmis.map((r) => (
                  <tr key={r.id} className="hover:bg-[var(--surface-creuse)]">
                    <Td chiffres fort>
                      <Link href={`/commercial/activite/rapports/${r.id}`} className="text-marque-600 hover:underline">
                        {r.numero}
                      </Link>
                    </Td>
                    <Td>{r.commercial}</Td>
                    <Td chiffres>{fmtDateIso(r.semaine)}</Td>
                    <Td aligne="droite" chiffres>
                      {r.chiffres?.visitesChantier}
                    </Td>
                    <Td aligne="droite" chiffres>
                      {r.chiffres?.rendezVous}
                    </Td>
                    <Td aligne="droite" chiffres>
                      {r.chiffres?.devis}
                    </Td>
                    <Td aligne="droite" chiffres>
                      {fmt(r.chiffres?.montantGagne ?? 0)}
                    </Td>
                    <Td>
                      <span className="flex flex-wrap gap-1">
                        <Pastille ton={r.statut === "vu" ? "valide" : "alerte"}>{LIBELLE_STATUT_RAPPORT[r.statut]}</Pastille>
                        {r.aTemps === false && <Pastille ton="danger">En retard</Pastille>}
                      </span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
          )}
        </section>
      )}
    </>
  );
}
