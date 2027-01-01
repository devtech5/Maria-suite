import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Avertissement, BaseLegale, LISTE } from "@/components/audit-interne/blocs";
import { ReponsesPoint } from "@/components/audit-interne/declarations";
import { FormulaireCorrection } from "@/components/audit-interne/formulaires";
import { EnTetePage, Pastille, type TonPastille } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { membresEntreprise } from "@/modules/archives/requetes";
import { sessionAudit } from "@/modules/audit-interne/acces";
import { ORGANISMES, REPONSES, pointDe, type EtatPoint, type Organisme, type PointVu } from "@/modules/audit-interne/regles";
import { pointsDe } from "@/modules/audit-interne/requetes";
import { ajouterJours, jourLocal } from "@/modules/presences/calcul";

export const metadata: Metadata = { title: "Points à vérifier sur place" };

const TONS: Record<EtatPoint, TonPastille> = { a_verifier: "alerte", conforme: "valide", non_conforme: "danger", sans_objet: "neutre" };

function reponse(p: PointVu, mois: number): string | null {
  if (!p.verifieLe) return null;
  const quand = `le ${fmtDateIso(p.verifieLe)}${p.par ? ` par ${p.par}` : ""}`;
  return p.etat === "a_verifier" ? `Dernière réponse ${quand} : à revoir tous les ${mois} mois.` : `Répondu ${quand}.`;
}

export default async function PageDeclarations() {
  const { session, acteur } = await sessionAudit();
  if (!acteur.auditer) redirect("/audit/corrections");
  const aujourdhui = jourLocal(new Date());
  const [points, membres] = await Promise.all([pointsDe(session.organizationId, aujourdhui), membresEntreprise(session.organizationId)]);
  return (
    <>
      <EnTetePage titre="Points à vérifier sur place" sousTitre="Ce que l'application ne peut pas voir. Répondez après avoir vu le papier, l'affichage ou le portail. Chaque réponse porte votre nom et se redemande." />
      <div className="space-y-6">
        {(Object.keys(ORGANISMES) as Organisme[]).map((o) => {
          const siens = points.filter((p) => pointDe(p.cle)!.organisme === o);
          if (siens.length === 0) return null;
          return (
            <section key={o}>
              <h2 className="mb-2 text-base font-semibold">{ORGANISMES[o]}</h2>
              <ul className={LISTE}>
                {siens.map((p) => {
                  const d = pointDe(p.cle)!;
                  const vu = reponse(p, d.moisValables);
                  return (
                    <li key={p.cle} className="space-y-1.5 px-4 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="min-w-0 flex-1 basis-60 font-medium">{d.titre}</p>
                        <Pastille ton={TONS[p.etat]}>{p.etat === "a_verifier" ? "À vérifier" : REPONSES[p.etat]}</Pastille>
                      </div>
                      <p className="text-sm text-[var(--encre-douce)]">{`${d.risque} ${d.remede}`}</p>
                      {d.base && <BaseLegale base={d.base} />}
                      {p.precision && <p className="text-sm" translate="no">{`« ${p.precision} »`}</p>}
                      {vu && <p className="text-xs text-[var(--encre-faible)]">{vu}</p>}
                      <div className="flex flex-wrap items-start gap-2 pt-1">
                        <ReponsesPoint point={p.cle} titre={d.titre} etat={p.etat} />
                        {p.etat === "non_conforme" && <FormulaireCorrection discret sujet={p.cle} texte={d.remede} membres={membres} echeance={ajouterJours(aujourdhui, 15)} />}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      <Avertissement />
    </>
  );
}
