import type { Metadata } from "next";

import { CaseEtape, CloreParcours, OuvrirParcours } from "@/components/activite-commerciale/formulaires";
import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { accesActivite } from "@/modules/activite-commerciale/acces";
import { PHASES_INTEGRATION, etapeEnRetard, jourDuParcours } from "@/modules/activite-commerciale/regles";
import { chiffresPeriode, commerciauxSuivis, listerParcours } from "@/modules/activite-commerciale/requetes";
import { aujourdhuiPour } from "@/modules/crm/requetes";
import { ajouterJours } from "@/modules/taches/rapports-regles";

export const metadata: Metadata = { title: "Intégration 90 jours" };

/** La feuille de route d'un nouveau commercial à 30, 60 et 90 jours. */
export default async function PageIntegration() {
  const a = await accesActivite();
  if (!a.affaires) return <AccesRefuse droit="commercial.prospection.planifier" />;
  const org = a.session.organizationId;
  const [aujourdhui, equipe, parcours] = await Promise.all([aujourdhuiPour(org), commerciauxSuivis(org), a.superviser ? listerParcours(org, null) : a.monCommercialId ? listerParcours(org, a.monCommercialId) : []]);
  const chiffres = await Promise.all(
    parcours.map((p) => {
      const dernier = p.closLe ? p.closLe.toISOString().slice(0, 10) : aujourdhui;
      return dernier < p.debut ? null : chiffresPeriode(org, { id: p.commercialId, userId: p.commercialUserId }, p.debut, dernier);
    }),
  );
  const enCours = new Set(parcours.filter((p) => !p.closLe).map((p) => p.commercialId));

  return (
    <>
      <EnTetePage
        titre="Intégration 90 jours"
        sousTitre="Les actions prioritaires et les livrables attendus à 30, 60 et 90 jours"
        actions={a.superviser && <OuvrirParcours commerciaux={equipe.filter((c) => !enCours.has(c.id))} aujourdhui={aujourdhui} />}
      />
      {parcours.length === 0 ? (
        <EtatVide
          titre="Aucun parcours d'intégration"
          message={a.superviser ? "À l'arrivée d'un commercial, ouvrez son parcours : il reçoit sa feuille de route, vous validez ses livrables." : "La Gérance ouvre votre parcours à votre arrivée."}
        />
      ) : (
        <div className="space-y-6">
          {parcours.map((p, i) => {
            const jour = jourDuParcours(p.debut, aujourdhui);
            const faites = p.etapes.filter((e) => e.faitLe).length;
            const c = chiffres[i];
            return (
              <section key={p.id} className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold">{p.commercial}</h2>
                    <p className="text-sm text-[var(--encre-douce)]">
                      Depuis le {fmtDateIso(p.debut)} · {faites} étape{faites > 1 ? "s" : ""} sur {p.etapes.length}
                    </p>
                    {c && (
                      <p className="text-sm text-[var(--encre-douce)]">
                        Depuis l&apos;arrivée : {c.nouveauxProspects} prospects, {c.rendezVous} rendez-vous, {c.devis} devis, {c.affairesGagnees} affaires gagnées
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {p.closLe ? <Pastille ton="valide">Clos</Pastille> : <Pastille ton={jour > 90 ? "danger" : "marque"}>{jour < 1 ? "À venir" : jour > 90 ? "90 jours passés" : `Jour ${jour}`}</Pastille>}
                    {a.superviser && !p.closLe && <CloreParcours id={p.id} />}
                  </div>
                </div>
                <div className="mt-4 grid gap-4 lg:grid-cols-3">
                  {PHASES_INTEGRATION.map((phase) => (
                    <div key={phase.cle} className="rounded-xl border border-[var(--filet)] p-3">
                      <h3 className="text-sm font-semibold">{phase.libelle}</h3>
                      <p className="mb-2 text-xs text-[var(--encre-faible)]">
                        Jours {phase.du} à {phase.au} · jusqu&apos;au {fmtDateIso(ajouterJours(p.debut, phase.au - 1))}
                      </p>
                      {(["action", "livrable"] as const).map((type) => (
                        <div key={type} className="mb-2">
                          <p className="px-2 text-xs font-semibold text-[var(--encre-douce)]">{type === "action" ? "Actions" : "Livrables, validés par la Gérance"}</p>
                          <ul>
                            {p.etapes.map((e, rang) =>
                              e.phase === phase.cle && e.type === type ? (
                                <CaseEtape
                                  key={rang}
                                  id={p.id}
                                  rang={rang}
                                  libelle={e.libelle}
                                  fait={e.faitLe !== null}
                                  retard={!p.closLe && etapeEnRetard(e, jour)}
                                  precision={e.faitLe ? `${fmtDateIso(e.faitLe)}, ${e.faitPar}` : !p.closLe && etapeEnRetard(e, jour) ? "En retard" : null}
                                  modifiable={!p.closLe && (a.superviser || type === "action")}
                                />
                              ) : null,
                            )}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
                {p.bilan && (
                  <div className="mt-4 text-sm">
                    <p className="font-semibold">Bilan</p>
                    <p className="whitespace-pre-line">{p.bilan}</p>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
