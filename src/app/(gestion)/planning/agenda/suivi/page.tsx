import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { EnTetePage, EtatVide } from "@/components/ui/primitives";
import { accesPlanning } from "@/modules/planning/acces";
import { titreJour } from "@/modules/planning/affichage";
import { lundiDe } from "@/modules/planning/calcul";
import { jourReel } from "@/modules/planning/departement-regles";
import { fuseauEntreprise, membresPlanning } from "@/modules/planning/requetes";
import { decisionsEntre, planDeSemaine, reunionsEntre, type SuiviLu } from "@/modules/planning/suivi";
import { enRetard, reprise, RUBRIQUES, vueSuivi, VUES_SUIVI, type Rubrique, type VueSuivi } from "@/modules/planning/suivi-regles";
import { ajouterJours, heureLocale, jourLocal } from "@/modules/presences/calcul";

import { CarteSuivi, NouvelleLigne, type LigneAffichee, type SaisieSuiviEcran } from "./composants";
import { deLaDirection } from "@/lib/reglages";

export const generateMetadata = (): Metadata => ({ title: `Suivi ${deLaDirection()}` });

/** Ce que la Présidente décide et ce qui doit être fait : les trois tableaux de son assistant(e). */
export default async function PageSuivi({ searchParams }: PageProps<"/planning/agenda/suivi">) {
  const { session, agenda } = await accesPlanning();
  if (!agenda.tient) redirect("/planning/agenda");
  const org = session.organizationId;
  const p = await searchParams;
  const vue = vueSuivi(p.vue);
  const fuseau = await fuseauEntreprise(org);
  const aujourdhui = jourLocal(new Date(), fuseau);
  const lundi = lundiDe(typeof p.semaine === "string" && jourReel(p.semaine) ? p.semaine : aujourdhui);
  const dimanche = ajouterJours(lundi, 6);
  const [membres, reunions, lignes] = await Promise.all([
    membresPlanning(org),
    reunionsEntre(org, lundi),
    vue === "plan" ? planDeSemaine(org, lundi) : vue === "decisions" ? decisionsEntre(org, lundi, dimanche) : Promise.resolve([] as SuiviLu[]),
  ]);

  const affiche = (l: SuiviLu): LigneAffichee => ({
    id: l.ligne.id,
    version: l.ligne.version,
    libelle: l.ligne.libelle,
    jour: l.ligne.jour,
    decision: l.ligne.decision,
    rubrique: l.ligne.rubrique as Rubrique | null,
    evenementId: l.ligne.evenementId,
    responsableUserId: l.ligne.responsableUserId,
    responsableNom: l.ligne.responsableNom,
    responsable: l.responsable,
    echeance: l.ligne.echeance,
    priorite: l.ligne.priorite as LigneAffichee["priorite"],
    resultatAttendu: l.ligne.resultatAttendu,
    observation: l.ligne.observation,
    statut: l.statut,
    tache: l.tacheNumero,
    relancee: l.ligne.relanceeLe ? jourLocal(l.ligne.relanceeLe, fuseau) : null,
    retard: enRetard({ echeance: l.ligne.echeance, statut: l.statut }, aujourdhui),
    reprise: vue !== "reunions" && reprise({ jour: l.ligne.jour, closeJour: l.closeJour }, lundi),
  });
  const saisie: SaisieSuiviEcran = {
    membres,
    reunions: reunions.map((r) => ({ id: r.evenement.id, titre: `${titreJour(jourLocal(r.evenement.debut, fuseau))}, ${r.evenement.titre}` })),
    jour: aujourdhui >= lundi && aujourdhui <= dimanche ? aujourdhui : lundi,
  };
  const lien = (v: VueSuivi, l: string) => `/planning/agenda/suivi?vue=${v}&semaine=${l}`;
  const bouton = "flex h-10 items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 text-sm hover:bg-[var(--surface-creuse)]";
  const carte = (l: SuiviLu) => <CarteSuivi key={`${l.ligne.id}-${l.ligne.version}`} ligne={affiche(l)} auPlan={vue === "plan"} saisie={saisie} />;

  return (
    <>
      <EnTetePage
        titre={`Suivi ${deLaDirection()}`}
        sousTitre={`Semaine du ${titreJour(lundi)} au ${titreJour(dimanche)}. Ce qui n'est pas réalisé revient de lui-même la semaine suivante.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/planning/agenda" className="flex h-cible items-center px-2 text-sm font-medium text-marque-600 hover:underline">
              Retour à l&apos;agenda
            </Link>
            <Link href={`/imprimer/suivi-direction?vue=${vue}&semaine=${lundi}`} className="flex h-cible items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
              Imprimer
            </Link>
            <NouvelleLigne saisie={saisie} vue={vue} principal />
          </div>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <nav aria-label="Tableau" className="flex rounded-lg border border-[var(--filet)] bg-[var(--surface)] p-1">
          {(Object.keys(VUES_SUIVI) as VueSuivi[]).map((v) => (
            <Link key={v} href={lien(v, lundi)} aria-current={v === vue ? "page" : undefined} className={`flex h-8 items-center rounded-md px-3 text-sm font-semibold ${v === vue ? "bg-marque-600 text-white" : "hover:bg-[var(--surface-creuse)]"}`}>
              {VUES_SUIVI[v]}
            </Link>
          ))}
        </nav>
        <Link href={lien(vue, ajouterJours(lundi, -7))} className={bouton}>
          ‹ Précédente
        </Link>
        <Link href={lien(vue, lundiDe(aujourdhui))} className={bouton}>
          Cette semaine
        </Link>
        <Link href={lien(vue, ajouterJours(lundi, 7))} className={bouton}>
          Suivante ›
        </Link>
      </div>

      {vue === "plan" && (
        <ol className="space-y-4">
          {(Object.keys(RUBRIQUES) as Rubrique[]).map((r, i) => {
            const siennes = lignes.filter((l) => l.ligne.rubrique === r);
            return (
              <li key={r}>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">
                    <span className="chiffres mr-2 text-[var(--encre-faible)]">{String(i + 1).padStart(2, "0")}</span>
                    {RUBRIQUES[r]}
                  </h2>
                  <NouvelleLigne saisie={saisie} vue="plan" rubrique={r} />
                </div>
                {siennes.length > 0 ? <ul className="space-y-2">{siennes.map(carte)}</ul> : <p className="rounded-lg border border-dashed border-[var(--filet)] px-3 py-2 text-xs text-[var(--encre-faible)]">Rien à faire</p>}
              </li>
            );
          })}
        </ol>
      )}
      {vue === "decisions" && (lignes.length > 0 ? <ul className="space-y-2">{lignes.map(carte)}</ul> : <EtatVide titre="Aucune décision à suivre" message="Notez ici chaque décision ou instruction de la Présidente." />)}
      {vue === "reunions" &&
        (reunions.length === 0 ? (
          <EtatVide titre="Aucune réunion cette semaine" message="Les rendez-vous posés à l'agenda apparaissent ici d'eux-mêmes." />
        ) : (
          <ul className="space-y-4">
            {reunions.map(({ evenement: e, participants, suites }) => (
              <li key={e.id} className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="text-xs text-[var(--encre-faible)]">
                      {titreJour(jourLocal(e.debut, fuseau))}, {heureLocale(e.debut, fuseau)} à {heureLocale(e.fin, fuseau)}
                    </p>
                    <h2 className="font-semibold">{e.titre}</h2>
                    <p className="text-sm text-[var(--encre-douce)]">{participants.length > 0 ? participants.join(", ") : "Aucun participant noté"}</p>
                    {e.note && <p className="mt-1 text-sm">Objectif : {e.note}</p>}
                  </div>
                  <NouvelleLigne saisie={saisie} vue="reunions" evenementId={e.id} jour={jourLocal(e.debut, fuseau)} />
                </div>
                {suites.length > 0 && <ul className="mt-3 space-y-2">{suites.map(carte)}</ul>}
              </li>
            ))}
          </ul>
        ))}
    </>
  );
}
