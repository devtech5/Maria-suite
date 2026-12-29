import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DeclarerPret, EtapePlan, ModifierPlan, OuvrirPlan } from "@/components/technicien/formulaires";
import { EtatVide, Pastille } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { aujourdhuiPour } from "@/modules/crm/requetes";
import { chantierOuvert } from "@/modules/projets/journal";
import { accesChantier } from "@/modules/projets/journal-acces";
import { ETAPES, LIBELLE_AVIS, LIBELLE_ETAT_MATERIEL, LIBELLE_FAMILLE, LIBELLE_PHASE, MATERIEL, PHASES, avancementPhase, echeances, manquesAuDemarrage, phaseEnRetard } from "@/modules/technicien/regles";
import { planDe } from "@/modules/technicien/requetes";

import { EnTeteChantier, LIEN_BOUTON } from "../entete";

export const metadata: Metadata = { title: "Préparation du chantier" };

/** Le plan de travail du technicien : études, planification, exécution, réception, et le matériel à réunir. */
export default async function PagePreparation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await accesChantier(id);
  if (!a || !a.voir) notFound();
  const [plan, aujourdhui] = await Promise.all([planDe(a.session.organizationId, id), aujourdhuiPour(a.session.organizationId)]);
  const ouvert = chantierOuvert(a.projet.statut);
  const ecrire = ouvert && a.rediger;

  if (!plan) {
    return (
      <>
        <EnTeteChantier projet={a.projet} titre="Préparation" actif="preparation" actions={ecrire && <OuvrirPlan projetId={id} aujourdhui={aujourdhui} />} />
        <EtatVide titre="Pas encore de plan de travail" message="Études en 15 jours, planification en 7 jours, puis exécution et réception : le plan suit chaque étape et le matériel à réunir avant de démarrer." />
      </>
    );
  }
  const dates = echeances(plan.debut);
  const retard = phaseEnRetard(plan.debut, plan.etapes, aujourdhui);
  const manques = manquesAuDemarrage(plan);

  return (
    <>
      <EnTeteChantier
        projet={a.projet}
        titre={`Plan de travail ${plan.numero}`}
        actif="preparation"
        actions={
          <>
            <Link href={`/imprimer/plan-travail/${id}`} className={LIEN_BOUTON}>
              Imprimer
            </Link>
            {ecrire && !plan.pretLe && <ModifierPlan projetId={id} valeurs={plan} />}
          </>
        }
      />
      <section className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
        <div className="min-w-0 flex-1 basis-72 text-sm">
          {plan.pretLe ? (
            <p>
              <Pastille ton="valide">Prêt à démarrer</Pastille>
              <span className="ml-2">
                Déclaré le {fmtDateIso(plan.pretLe.toISOString().slice(0, 10))}
                {plan.pretPar && ` par ${plan.pretPar}`}
              </span>
            </p>
          ) : manques.length ? (
            <p>
              <span className="font-semibold">Avant de démarrer, il manque</span> {manques.join(" ; ")}.
            </p>
          ) : (
            <p className="font-semibold text-valide-600">Tout est prêt : le conducteur de travaux peut déclarer le démarrage.</p>
          )}
        </div>
        {ouvert && a.valider && (plan.pretLe || manques.length === 0) && <DeclarerPret projetId={id} pret={plan.pretLe !== null} />}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {PHASES.map((phase) => {
          const av = avancementPhase(phase, plan.etapes);
          const datee = phase === "etudes" || phase === "planification";
          const enRetard = datee && !av.complete && aujourdhui > dates[phase];
          return (
            <section key={phase} className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold">{LIBELLE_PHASE[phase]}</h2>
                  {datee && (
                    <p className={`text-xs ${enRetard ? "font-semibold text-danger-600" : "text-[var(--encre-faible)]"}`}>
                      À finir le {fmtDateIso(dates[phase])}
                      {enRetard && retard === phase && ", en retard"}
                    </p>
                  )}
                </div>
                <Pastille ton={av.complete ? "valide" : "neutre"}>
                  {av.faites} / {av.total}
                </Pastille>
              </div>
              <ul>
                {ETAPES.filter((e) => e.phase === phase).map((e) => {
                  const f = plan.etapes.find((x) => x.cle === e.cle);
                  return (
                    <EtapePlan
                      key={e.cle}
                      projetId={id}
                      cle={e.cle}
                      libelle={e.libelle}
                      fait={f !== undefined}
                      precision={f ? `${fmtDateIso(f.faiteLe)}, ${f.par}` : null}
                      modifiable={ecrire && (datee ? !plan.pretLe : phase === "execution" || plan.pretLe !== null)}
                    />
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 text-sm shadow-sm">
          <h2 className="font-semibold">Faisabilité</h2>
          <p>{plan.avis ? LIBELLE_AVIS[plan.avis] : "Avis à donner"}</p>
          {(
            [
              ["Objectifs du chantier", plan.objectifs],
              ["Contraintes et risques", plan.contraintes],
            ] as const
          ).map(([l, v]) => (
            <div key={l}>
              <h3 className="text-xs text-[var(--encre-faible)]">{l}</h3>
              <p className="whitespace-pre-line">{v ?? "À remplir"}</p>
            </div>
          ))}
        </section>
        <section className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 text-sm shadow-sm">
          <h2 className="mb-2 font-semibold">Matériel</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {(["protection", "controle"] as const).map((famille) => (
              <div key={famille}>
                <h3 className="mb-1 text-xs text-[var(--encre-faible)]">{LIBELLE_FAMILLE[famille]}</h3>
                <ul className="space-y-1">
                  {MATERIEL.filter((m) => m.famille === famille).map((m) => {
                    const etat = plan.materiel[m.cle] ?? "manquant";
                    return (
                      <li key={m.cle} className="flex justify-between gap-2">
                        <span>{m.libelle}</span>
                        <span className={`shrink-0 ${etat === "present" ? "text-valide-600" : etat === "manquant" ? "text-danger-600" : "text-[var(--encre-faible)]"}`}>{LIBELLE_ETAT_MATERIEL[etat]}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
