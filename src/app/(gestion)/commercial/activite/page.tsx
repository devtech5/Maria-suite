import type { Metadata } from "next";
import Link from "next/link";

import { JaugesObjectifs, TableauResultats } from "@/components/activite-commerciale/chiffres";
import { FixerObjectifs, NoterActivite } from "@/components/activite-commerciale/formulaires";
import { AccesRefuse } from "@/components/coque/acces-refuse";
import { CompteRenduSuivi } from "@/components/crm/gestes";
import { EnTetePage, EtatVide, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmt, fmtDateIso, fmtPeriode } from "@/lib/format";
import { accesActivite } from "@/modules/activite-commerciale/acces";
import { CLES_OBJECTIF, LIBELLE_OBJECTIF, LIBELLE_OBJECTIF_COURT, estLundi, finSemaine, lundiDe } from "@/modules/activite-commerciale/regles";
import { chiffresSemaine, commerciauxSuivis, journalDe, objectifsDe, optionsJournal } from "@/modules/activite-commerciale/requetes";
import { aujourdhuiPour } from "@/modules/crm/requetes";
import { LIBELLE_CANAL } from "@/modules/prospection/regles";
import { ajouterJours, estJour } from "@/modules/taches/rapports-regles";

export const metadata: Metadata = { title: "Activité commerciale" };

/**
 * La semaine d'un commercial : objectifs fixés par la Gérance, ce qui est
 * fait, et le journal jour par jour. La Gérance voit d'abord toute l'équipe,
 * puis ouvre la semaine de chacun.
 */
export default async function PageActivite({ searchParams }: PageProps<"/commercial/activite">) {
  const a = await accesActivite();
  if (!a.affaires) return <AccesRefuse droit="commercial.prospection.planifier" />;
  const org = a.session.organizationId;
  const [demande, aujourdhui, equipe] = await Promise.all([searchParams, aujourdhuiPour(org), commerciauxSuivis(org)]);
  const courante = lundiDe(aujourdhui);
  const lundi = estJour(demande.semaine) && lundiDe(demande.semaine) <= ajouterJours(courante, 7) ? lundiDe(demande.semaine) : courante;
  const moi = equipe.find((c) => c.id === a.monCommercialId) ?? null;
  const choisi = a.superviser && typeof demande.commercial === "string" ? (equipe.find((c) => c.id === demande.commercial) ?? null) : null;
  const vu = choisi ?? moi;

  const lien = (semaine: string, commercial = choisi?.id) => {
    const p = new URLSearchParams();
    if (semaine !== courante) p.set("semaine", semaine);
    if (commercial) p.set("commercial", commercial);
    const q = p.toString();
    return `/commercial/activite${q ? `?${q}` : ""}`;
  };

  const [options, detail, tableau] = await Promise.all([
    optionsJournal(org),
    vu ? Promise.all([chiffresSemaine(org, vu, lundi), objectifsDe(org, vu.id, lundi), journalDe(org, vu.userId as string, lundi, finSemaine(lundi))]) : null,
    a.superviser && !choisi ? Promise.all(equipe.map(async (c) => ({ c, chiffres: await chiffresSemaine(org, c, lundi), o: (await objectifsDe(org, c.id, lundi)).objectifs }))) : null,
  ]);
  const reperes = options.reperes.filter((r) => a.superviser || r.commercialId === a.monCommercialId);
  const mien = vu !== null && vu.userId === a.session.userId;

  return (
    <>
      <EnTetePage
        titre={choisi ? `Semaine de ${choisi.nom}` : "Activité commerciale"}
        sousTitre={`Semaine ${fmtPeriode(lundi, finSemaine(lundi))}`}
        actions={
          <>
            {a.superviser && vu && detail && estLundi(lundi) && <FixerObjectifs key={`${vu.id}-${lundi}`} commercialId={vu.id} nom={vu.nom} lundi={lundi} objectifs={detail[1].objectifs} />}
            <NoterActivite aujourdhui={aujourdhui} clients={options.clients} chantiers={options.chantiers} reperes={reperes} />
          </>
        }
      />

      <nav aria-label="Semaine" className="mb-4 flex flex-wrap items-center gap-2 text-sm font-semibold">
        <Link href={lien(ajouterJours(lundi, -7))} className="rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 py-1.5 hover:bg-[var(--surface-creuse)]">
          Semaine précédente
        </Link>
        {lundi !== courante && (
          <Link href={lien(courante)} className="rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 py-1.5 hover:bg-[var(--surface-creuse)]">
            Cette semaine
          </Link>
        )}
        {lundi <= courante && (
          <Link href={lien(ajouterJours(lundi, 7))} className="rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 py-1.5 hover:bg-[var(--surface-creuse)]">
            Semaine suivante
          </Link>
        )}
        {choisi && (
          <Link href={lien(lundi, "")} className="ml-auto text-marque-600 hover:underline">
            Toute l&apos;équipe
          </Link>
        )}
      </nav>

      {tableau && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold">L&apos;équipe</h2>
          {tableau.length === 0 ? (
            <EtatVide titre="Aucun commercial avec un compte" message="Enregistrez vos commerciaux dans « Commercial », liés à leur compte : leur activité se suit alors ici." />
          ) : (
            <Tableau>
              <thead>
                <tr>
                  <Th>Commercial</Th>
                  {CLES_OBJECTIF.map((cle) => (
                    <Th key={cle} aligne="droite">
                      <abbr title={LIBELLE_OBJECTIF[cle]} className="no-underline">
                        {LIBELLE_OBJECTIF_COURT[cle]}
                      </abbr>
                    </Th>
                  ))}
                  <Th aligne="droite">Gagné</Th>
                  <Th aligne="droite">Encaissé</Th>
                </tr>
              </thead>
              <tbody>
                {tableau.map(({ c, chiffres, o }) => (
                  <tr key={c.id} className="hover:bg-[var(--surface-creuse)]">
                    <Td fort>
                      <Link href={lien(lundi, c.id)} className="text-marque-600 hover:underline">
                        {c.nom}
                      </Link>
                    </Td>
                    {CLES_OBJECTIF.map((cle) => (
                      <Td key={cle} aligne="droite" chiffres>
                        <span className={chiffres[cle] >= o[cle] ? "font-semibold text-valide-600" : ""}>{chiffres[cle]}</span>
                        <span className="text-[var(--encre-faible)]"> / {o[cle]}</span>
                      </Td>
                    ))}
                    <Td aligne="droite" chiffres>
                      {fmt(chiffres.montantGagne)}
                    </Td>
                    <Td aligne="droite" chiffres>
                      {fmt(chiffres.encaissements)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
          )}
        </section>
      )}

      {!vu && !a.superviser && (
        <EtatVide titre="Votre compte n'est lié à aucun commercial" message="Demandez à la direction de vous enregistrer dans « Commercial », lié à votre compte : vos objectifs et vos chiffres s'afficheront ici." />
      )}

      {vu && detail && (
        <div className="space-y-6">
          <section>
            <h2 className="mb-1 text-sm font-semibold">{mien ? "Vos objectifs" : "Ses objectifs"}</h2>
            <p className="mb-2 text-xs text-[var(--encre-faible)]">
              {detail[1].depuis ? `Fixés par la Gérance à partir du ${fmtDateIso(detail[1].depuis)}.` : "Ceux de la feuille de route commerciale : la Gérance n'en a pas fixé d'autres."}
            </p>
            <JaugesObjectifs chiffres={detail[0]} objectifs={detail[1].objectifs} />
          </section>

          <section>
            <h2 className="mb-2 text-sm font-semibold">Résultats de la semaine</h2>
            <TableauResultats chiffres={detail[0]} />
          </section>

          <section>
            <h2 className="mb-2 text-sm font-semibold">Journal</h2>
            {detail[2].length === 0 ? (
              <EtatVide titre="Rien de noté cette semaine" message="Visites de chantier, rendez-vous, appels : chaque activité notée compte dans les objectifs et remplit le rapport du vendredi." />
            ) : (
              <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)]">
                {detail[2].map((l) => (
                  <li key={`${l.origine}-${l.id}`} className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3 text-sm">
                    <span className="chiffres w-24 shrink-0 text-[var(--encre-douce)]">
                      {fmtDateIso(l.jour)}
                      {l.heure && <span className="block text-xs">{l.heure}</span>}
                    </span>
                    <div className="min-w-0 flex-1 basis-60">
                      <p>
                        <span className="font-semibold">{l.lien ? <Link href={l.lien} className="hover:underline">{l.avec}</Link> : l.avec}</span>
                        {l.metier && <span className="text-[var(--encre-faible)]"> · {l.metier}</span>}
                      </p>
                      <p className="text-[var(--encre-douce)]">{l.objet}</p>
                      {l.compteRendu && <p className="mt-1 whitespace-pre-line">{l.compteRendu}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Pastille>{LIBELLE_CANAL[l.canal]}</Pastille>
                      {l.statut === "prevue" && <Pastille ton={l.jour < aujourdhui ? "danger" : "alerte"}>{l.jour < aujourdhui ? "En retard" : "Prévu"}</Pastille>}
                      {l.statut === "prevue" && l.origine === "echange" && mien && <CompteRenduSuivi echangeId={l.id} aujourdhui={aujourdhui} />}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </>
  );
}
