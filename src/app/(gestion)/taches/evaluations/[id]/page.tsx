import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { FormulaireAppreciation } from "@/components/taches/evaluations";
import { BarrePourcent, PastilleMention, TableauTachesEvaluees } from "@/components/taches/vue-evaluation";
import { CarteIndicateur, EnTetePage, Pastille } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { evaluationComplete } from "@/modules/taches/evaluations";
import { PART_APPRECIATION, PART_TACHES, formatNote, libellePeriode } from "@/modules/taches/evaluations-regles";

export const metadata: Metadata = { title: "Évaluation" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEURE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Abidjan" });
const fr = (j: string) => j.split("-").reverse().join("/");

/**
 * Une évaluation : qui évalue la lit, la complète et la publie ; le
 * collaborateur la lit une fois publiée.
 */
export default async function PageEvaluation({ params }: PageProps<"/taches/evaluations/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const session = await exigerEntreprise();
  const [droits, ligne] = await Promise.all([droitsActifs(), evaluationComplete(session.organizationId, id)]);
  if (!ligne) notFound();
  const e = ligne.evaluation;
  const evaluer = droits.has("taches.evaluer");
  const sienne = e.userId === session.userId && e.statut === "publiee";
  if (!evaluer && !sienne) return <AccesRefuse droit="taches.evaluer" />;
  const publiee = e.statut === "publiee";

  return (
    <>
      <EnTetePage
        titre={`${ligne.nom} · ${libellePeriode(e.periodeDebut, e.periodeFin)}`}
        sousTitre={[ligne.poste, ligne.service, ligne.matricule && `Matricule ${ligne.matricule}`].filter(Boolean).join(" · ")}
        actions={
          <>
          <Link
            href={`/imprimer/evaluation/${e.id}`}
            className="inline-flex h-cible items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]"
          >
            Imprimer la fiche
          </Link>
          <Link
            href={evaluer ? `/taches/evaluations?debut=${e.periodeDebut}&fin=${e.periodeFin}` : "/taches/evaluations"}
            className="inline-flex h-cible items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]"
          >
            Retour
          </Link>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-[var(--encre-douce)]">
        <Pastille ton={publiee ? "valide" : "neutre"}>{publiee ? "Publiée" : "Brouillon"}</Pastille>
        <span className="chiffres">{e.numero}</span>
        <span>
          · du {fr(e.periodeDebut)} au {fr(e.periodeFin)} · tâches arrêtées au {fr(e.calculeAu)}
        </span>
        {publiee && e.publieeLe && (
          <span>
            · publiée le {HEURE.format(e.publieeLe)}
            {ligne.evaluateur ? ` par ${ligne.evaluateur}` : ""}
          </span>
        )}
      </div>

      <section className="mb-5 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-5">
        <CarteIndicateur libelle="Réalisation" valeur={`${e.tauxRealisation} %`} ton={e.tauxRealisation >= 80 ? "valide" : e.tauxRealisation >= 50 ? "alerte" : "danger"} precision={`${e.tachesTerminees} terminée(s) sur ${e.tachesComptees}`} />
        <CarteIndicateur libelle="À temps" valeur={e.tauxPonctualite === null ? "–" : `${e.tauxPonctualite} %`} precision={`${e.tachesATemps} avant l'échéance`} />
        <CarteIndicateur libelle="Note des tâches" valeur={formatNote(e.noteTaches)} unite="/ 20" precision={`${PART_TACHES} % de la note finale`} />
        <CarteIndicateur libelle="Appréciation" valeur={formatNote(e.noteAppreciation)} unite="/ 20" precision={`${PART_APPRECIATION} % de la note finale`} />
        <CarteIndicateur libelle="Note finale" valeur={formatNote(e.noteFinale)} unite="/ 20" ton="marque" precision={<PastilleMention note={e.noteFinale} />} />
      </section>

      <div className="mb-4 flex items-center gap-3 text-sm">
        <span className="font-semibold">Travail rendu</span>
        <BarrePourcent valeur={e.tauxRealisation} />
      </div>

      {publiee && e.commentaire && (
        <section className="mb-4 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4">
          <h2 className="text-sm font-semibold">Appréciation de la direction</h2>
          <p className="mt-1 whitespace-pre-line text-sm">{e.commentaire}</p>
        </section>
      )}

      <div className="space-y-4">
        <TableauTachesEvaluees taches={e.tachesDetail} calculeAu={e.calculeAu} fin={e.periodeFin} />
        {evaluer && !publiee && (
          <FormulaireAppreciation id={e.id} appreciation={e.noteAppreciation === null ? "" : formatNote(e.noteAppreciation)} commentaire={e.commentaire ?? ""} />
        )}
      </div>
    </>
  );
}
