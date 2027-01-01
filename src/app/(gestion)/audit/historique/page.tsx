import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { LISTE } from "@/components/audit-interne/blocs";
import { FormulaireArreter } from "@/components/audit-interne/formulaires";
import { EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { sessionAudit } from "@/modules/audit-interne/acces";
import { comparerAudits } from "@/modules/audit-interne/regles";
import { auditsDe } from "@/modules/audit-interne/requetes";

export const metadata: Metadata = { title: "Audits arrêtés" };

export default async function PageHistorique() {
  const { session, acteur } = await sessionAudit();
  if (!acteur.auditer) redirect("/audit/corrections");
  const audits = await auditsDe(session.organizationId);
  return (
    <>
      <EnTetePage titre="Audits arrêtés" sousTitre="L'état de l'entreprise à une date, figé. Un audit par trimestre, et un avant les états financiers, montrent le chemin parcouru." actions={<FormulaireArreter />} />
      {audits.length === 0 ? (
        <EtatVide titre="Aucun audit arrêté" message="« Arrêter l'audit » garde les constats du jour et prépare le rapport à imprimer." />
      ) : (
        <ul className={LISTE}>
          {audits.map((a, i) => {
            const s = a.contenu.synthese;
            const ecart = audits[i + 1] ? comparerAudits(audits[i + 1].contenu, a.contenu) : null;
            return (
              <li key={a.id} className="space-y-1.5 px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1 basis-60">
                    <p className="font-semibold">{`${a.numero}, le ${fmtDateIso(a.jour)}`}</p>
                    <p className="text-xs text-[var(--encre-faible)]">{`Arrêté par ${a.arreteParNom}`}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Pastille ton={s.critique ? "danger" : "neutre"}>{`${s.critique} critique${s.critique > 1 ? "s" : ""}`}</Pastille>
                    <Pastille ton={s.important ? "alerte" : "neutre"}>{`${s.important} important${s.important > 1 ? "s" : ""}`}</Pastille>
                    <Pastille>{`${s.a_surveiller} à surveiller`}</Pastille>
                  </div>
                  <Link href={`/imprimer/audit/${a.id}`} className="flex h-8 items-center rounded-lg bg-marque-600 px-2.5 text-xs font-semibold text-white hover:bg-marque-700 print:hidden">
                    Ouvrir le rapport
                  </Link>
                </div>
                {ecart && ecart.resolus.length > 0 && <p className="text-sm text-valide-600">{`Réglé depuis le précédent : ${ecart.resolus.join(" ; ")}`}</p>}
                {ecart && ecart.nouveaux.length > 0 && <p className="text-sm text-danger-600">{`Nouveau : ${ecart.nouveaux.join(" ; ")}`}</p>}
                {a.conclusion && <p className="whitespace-pre-line text-sm text-[var(--encre-douce)]" translate="no">{a.conclusion}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
