import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { ChoixJourRapport, FormulaireRapport } from "@/components/taches/rapport-journalier";
import { PastilleRapport, VueRapport } from "@/components/taches/vue-rapport";
import { EnTetePage } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { ficheAuteur, maintenantPour, rapportDu, rapportsDe, tachesProposees } from "@/modules/taches/rapports";
import { JOURS_RATTRAPAGE, ajouterJours, estJour, formatDuree, jourLisible, modifiable, refusJour, type LigneRapport, type StatutRapport } from "@/modules/taches/rapports-regles";

export const metadata: Metadata = { title: "Mon rapport du jour" };

/**
 * Le rapport du jour du collaborateur : ses tâches ouvertes déjà listées, il
 * dit ce qu'il a fait, ce qui bloque, ce qu'il prévoit demain, et le soumet à
 * son responsable. Un jour passé se rattrape dans la semaine.
 */
export default async function PageMonRapport({ searchParams }: PageProps<"/taches/rapport">) {
  if (!(await peut("taches.executer"))) return <AccesRefuse droit="taches.executer" />;
  const session = await exigerEntreprise();
  const org = session.organizationId;
  const { jour: aujourdhui } = await maintenantPour(org);
  const demande = (await searchParams).jour;
  const jour = typeof demande === "string" && estJour(demande) && !refusJour(demande, aujourdhui) ? demande : aujourdhui;

  const [rapport, proposees, fiche, historique] = await Promise.all([
    rapportDu(org, session.userId, jour),
    tachesProposees(org, session.userId, jour),
    ficheAuteur(org, session.userId),
    rapportsDe(org, session.userId),
  ]);
  const statut = (rapport?.statut ?? "brouillon") as StatutRapport;

  // Les lignes déjà écrites d'abord, puis les tâches ouvertes qui n'y sont pas encore.
  const deja = new Set((rapport?.lignes ?? []).flatMap((l) => (l.tacheId ? [l.tacheId] : [])));
  const lignes: LigneRapport[] = [
    ...(rapport?.lignes ?? []),
    ...proposees
      .filter((t) => !deja.has(t.id))
      .map((t): LigneRapport => ({ tacheId: t.id, numero: t.numero, libelle: t.titre, statut: t.statut === "terminee" ? "terminee" : "en_cours", avancement: t.statut === "terminee" ? 100 : null, minutes: 0, commentaire: "" })),
  ];

  return (
    <>
      <EnTetePage
        titre={`Rapport du ${jourLisible(jour)}`}
        sousTitre={`${fiche.nom}${fiche.poste ? ` · ${fiche.poste}` : ""}${fiche.service ? ` · ${fiche.service}` : ""} · Responsable : ${fiche.superieurNom ?? "la direction"}`}
        actions={
          <>
            <ChoixJourRapport jour={jour} min={ajouterJours(aujourdhui, -JOURS_RATTRAPAGE)} max={aujourdhui} chemin="/taches/rapport" />
            <Link href="/imprimer/rapport-journalier" className="inline-flex h-cible items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
              Fiche vierge
            </Link>
            {rapport?.numero && (
              <Link href={`/imprimer/rapport-journalier/${rapport.id}`} className="inline-flex h-cible items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
                Imprimer
              </Link>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <PastilleRapport statut={statut} />
        {rapport?.numero && <span className="chiffres text-[var(--encre-douce)]">{rapport.numero}</span>}
        {statut === "brouillon" && jour === aujourdhui && <span className="text-[var(--encre-douce)]">À soumettre avant 17 h 30. Les tâches que vous ne touchez pas ne sont pas enregistrées.</span>}
        {statut === "soumis" && <span className="text-[var(--encre-douce)]">En attente de validation. Vous pouvez encore le corriger et le soumettre à nouveau.</span>}
      </div>
      {statut === "a_reprendre" && rapport?.commentaire && (
        <p role="alert" className="mb-4 rounded-lg bg-danger-50 px-3 py-2 text-sm font-medium text-danger-600">
          À reprendre : {rapport.commentaire}
        </p>
      )}
      {statut === "valide" && rapport?.commentaire && <p className="mb-4 rounded-lg bg-valide-50 px-3 py-2 text-sm font-medium text-valide-600">Mot du responsable : {rapport.commentaire}</p>}

      {rapport && !modifiable(statut) ? (
        <VueRapport lignes={rapport.lignes} minutes={rapport.minutes} difficultes={rapport.difficultes} prevuDemain={rapport.prevuDemain} />
      ) : (
        <FormulaireRapport key={`${jour}-${rapport?.version ?? 0}`} jour={jour} lignesInitiales={lignes} difficultes={rapport?.difficultes ?? null} prevuDemain={rapport?.prevuDemain ?? null} dejaSoumis={statut === "soumis"} />
      )}

      {historique.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 text-base font-semibold">Mes derniers rapports</h2>
          <ul className="divide-y divide-[var(--filet)] rounded-2xl border border-[var(--filet)] bg-[var(--surface)]">
            {historique.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                <Link href={refusJour(h.jour, aujourdhui) ? `/taches/rapports/${h.id}` : `/taches/rapport?jour=${h.jour}`} className="font-medium hover:underline">
                  {jourLisible(h.jour)}
                </Link>
                <span className="flex items-center gap-3">
                  <span className="chiffres text-[var(--encre-douce)]">{formatDuree(h.minutes)}</span>
                  <PastilleRapport statut={h.statut as StatutRapport} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
