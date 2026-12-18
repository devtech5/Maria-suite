import type { Metadata } from "next";
import Link from "next/link";

import { BoutonEtablir, BoutonEtablirToutes, ChoixPeriode, NouvelleEvaluation } from "@/components/taches/evaluations";
import { BarrePourcent, PastilleMention } from "@/components/taches/vue-evaluation";
import { CarteIndicateur, EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { classement, collaborateursEvaluables, listeEvaluations, type ResumeEvaluation } from "@/modules/taches/evaluations";
import { CREDIT_EN_RETARD, PART_APPRECIATION, PART_TACHES, estJour, formatNote, libellePeriode, periodeDe } from "@/modules/taches/evaluations-regles";
import { maintenantPour } from "@/modules/taches/rapports";

export const metadata: Metadata = { title: "Évaluations" };

const TH = "border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3.5 py-2.5";
const TD = "border-b border-[var(--filet)] px-3.5 py-2.5";

function ListeEvaluations({ evaluations, vide }: { evaluations: ResumeEvaluation[]; vide: string }) {
  if (evaluations.length === 0) return <p className="text-sm text-[var(--encre-douce)]">{vide}</p>;
  return (
    <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)]">
      {evaluations.map((e) => (
        <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
          <Link href={`/taches/evaluations/${e.id}`} className="font-medium hover:underline">
            {e.nom}
            <span className="ml-2 font-normal text-[var(--encre-faible)]">
              {libellePeriode(e.periodeDebut, e.periodeFin)} · {e.numero}
            </span>
          </Link>
          <span className="flex items-center gap-3">
            <span className="chiffres text-[var(--encre-douce)]">
              {e.tauxRealisation} % · {formatNote(e.noteFinale)} / 20
            </span>
            <Pastille ton={e.statut === "publiee" ? "valide" : "neutre"}>{e.statut === "publiee" ? "Publiée" : "Brouillon"}</Pastille>
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Évaluations. Qui évalue voit le classement en direct de la période — chaque
 * collaborateur à qui des tâches ont été fixées, son pourcentage de
 * réalisation et sa note des tâches — puis établit, complète et publie
 * l'évaluation de chacun. Le collaborateur, lui, lit ses évaluations publiées.
 */
export default async function PageEvaluations({ searchParams }: PageProps<"/taches/evaluations">) {
  const session = await exigerEntreprise();
  const org = session.organizationId;
  const [droits, { jour: aujourdhui }] = await Promise.all([droitsActifs(), maintenantPour(org)]);

  if (!droits.has("taches.evaluer")) {
    const miennes = await listeEvaluations(org, { userId: session.userId });
    return (
      <>
        <EnTetePage titre="Mes évaluations" sousTitre="Votre travail évalué sur les tâches qui vous ont été fixées, en pourcentage et sur 20." />
        {miennes.length === 0 ? (
          <EtatVide titre="Aucune évaluation publiée" message="Quand la direction publiera votre évaluation d'une période, elle apparaîtra ici et vous en serez prévenu." />
        ) : (
          <ListeEvaluations evaluations={miennes} vide="" />
        )}
      </>
    );
  }

  const params = await searchParams;
  const defaut = periodeDe("mois", aujourdhui);
  const debut = estJour(params.debut) ? params.debut : defaut.debut;
  const fin = estJour(params.fin) && params.fin >= debut ? params.fin : debut === defaut.debut ? defaut.fin : debut;

  const [lignes, collaborateurs, recentes] = await Promise.all([classement(org, debut, fin, aujourdhui), collaborateursEvaluables(org), listeEvaluations(org, {}, 30)]);
  const notees = lignes.filter((l) => l.bilan.noteTaches !== null);
  const moyenne = (valeurs: number[]) => (valeurs.length ? Math.round(valeurs.reduce((s, v) => s + v, 0) / valeurs.length) : null);
  const tauxMoyen = moyenne(notees.map((l) => l.bilan.tauxRealisation));
  const noteMoyenne = moyenne(notees.map((l) => l.bilan.noteTaches!));
  const etablies = lignes.filter((l) => l.evaluation).length;

  return (
    <>
      <EnTetePage titre="Évaluations" sousTitre={`Classement sur les tâches fixées · ${libellePeriode(debut, fin)}`} actions={<ChoixPeriode debut={debut} fin={fin} chemin="/taches/evaluations" />} />

      {lignes.length > 0 && (
        <div className="mb-4 flex flex-wrap items-start gap-2">
          {etablies < lignes.length && <BoutonEtablirToutes debut={debut} fin={fin} />}
          {etablies > 0 && (
            <Link href={`/imprimer/evaluations?debut=${debut}&fin=${fin}`} className="inline-flex h-cible items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
              Imprimer les fiches de la période
            </Link>
          )}
        </div>
      )}

      <section className="mb-5 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <CarteIndicateur libelle="Collaborateurs notés" valeur={String(notees.length)} precision={`${lignes.length} avec des tâches fixées`} />
        <CarteIndicateur libelle="Réalisation moyenne" valeur={tauxMoyen === null ? "–" : `${tauxMoyen} %`} ton={tauxMoyen === null ? "neutre" : tauxMoyen >= 80 ? "valide" : tauxMoyen >= 50 ? "alerte" : "danger"} />
        <CarteIndicateur libelle="Note moyenne" valeur={noteMoyenne === null ? "–" : formatNote(noteMoyenne)} unite="/ 20" />
        <CarteIndicateur libelle="Évaluations établies" valeur={`${etablies} / ${lignes.length}`} ton={lignes.length && etablies >= lignes.length ? "valide" : "neutre"} />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {lignes.length === 0 ? (
            <EtatVide
              titre="Aucune tâche fixée sur la période"
              message="Le classement se remplit avec les tâches confiées aux collaborateurs (Tâches > Nouvelle tâche > Confier à), dont l'échéance tombe dans la période."
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-bold uppercase tracking-wider text-[var(--encre-faible)]">
                    <th className={TH}>#</th>
                    <th className={TH}>Collaborateur</th>
                    <th className={`${TH} text-right`}>Terminées</th>
                    <th className={TH}>Réalisation</th>
                    <th className={`${TH} text-right`}>À temps</th>
                    <th className={`${TH} text-right`}>Note / 20</th>
                    <th className={TH}>Mention</th>
                    <th className={TH} />
                  </tr>
                </thead>
                <tbody>
                  {lignes.map((l, i) => (
                    <tr key={l.employeeId}>
                      <td className={`${TD} chiffres text-[var(--encre-faible)]`}>{l.bilan.noteTaches === null ? "–" : i + 1}</td>
                      <td className={TD}>
                        <p className="font-semibold">{l.nom}</p>
                        <p className="text-xs text-[var(--encre-faible)]">{[l.poste, l.service].filter(Boolean).join(" · ") || "—"}</p>
                      </td>
                      <td className={`${TD} chiffres text-right`}>
                        {l.bilan.terminees} / {l.bilan.comptees}
                        {l.bilan.pasEncoreDues > 0 && <span className="block text-xs text-[var(--encre-faible)]">+{l.bilan.pasEncoreDues} à venir</span>}
                      </td>
                      <td className={TD}>{l.bilan.comptees ? <BarrePourcent valeur={l.bilan.tauxRealisation} /> : <span className="text-[var(--encre-faible)]">à venir</span>}</td>
                      <td className={`${TD} chiffres text-right`}>{l.bilan.tauxPonctualite === null ? "–" : `${l.bilan.tauxPonctualite} %`}</td>
                      <td className={`${TD} chiffres text-right text-base font-bold`}>{formatNote(l.bilan.noteTaches)}</td>
                      <td className={TD}>
                        <PastilleMention note={l.bilan.noteTaches} />
                      </td>
                      <td className={`${TD} text-right`}>
                        {l.evaluation ? (
                          <Link href={`/taches/evaluations/${l.evaluation.id}`} className="text-xs font-semibold text-marque-600 hover:underline">
                            {l.evaluation.statut === "publiee" ? `Publiée · ${formatNote(l.evaluation.noteFinale)}` : "Brouillon"}
                          </Link>
                        ) : (
                          <BoutonEtablir employeeId={l.employeeId} debut={debut} fin={fin} />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <section className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4">
            <h2 className="mb-2 text-sm font-semibold">Évaluer un autre collaborateur sur cette période</h2>
            <NouvelleEvaluation collaborateurs={collaborateurs} debut={debut} fin={fin} />
          </section>
        </div>

        <div className="space-y-4">
          <section className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 text-sm">
            <h2 className="font-semibold">Comment se calcule la note</h2>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-[var(--encre-douce)]">
              <li>Comptent les tâches fixées au collaborateur par quelqu&apos;un d&apos;autre, dont l&apos;échéance tombe dans la période. Celles qu&apos;il s&apos;est créées lui-même et les annulées ne comptent pas.</li>
              <li>Chaque tâche pèse selon sa priorité : basse ×1, normale ×2, haute ×3, urgente ×4.</li>
              <li>
                <strong>Réalisation</strong> : part du poids des tâches terminées. <strong>À temps</strong> : part des terminées avant l&apos;échéance.
              </li>
              <li>Note des tâches sur 20 : terminée à temps = 100 %, en retard = {CREDIT_EN_RETARD} %, non terminée = 0. Une tâche pas encore échue n&apos;est pas comptée.</li>
              <li>
                Note finale : {PART_TACHES} % la note des tâches, {PART_APPRECIATION} % l&apos;appréciation de la direction quand elle est donnée.
              </li>
              <li>Mentions : Excellent dès 16, Très bien dès 14, Bien dès 12, Passable dès 10, Insuffisant en dessous.</li>
            </ul>
          </section>
          <section>
            <h2 className="mb-2 text-sm font-semibold">Dernières évaluations</h2>
            <ListeEvaluations evaluations={recentes} vide="Aucune évaluation établie pour l'instant." />
          </section>
        </div>
      </div>
    </>
  );
}
