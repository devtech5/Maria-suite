import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { BaseLegale, LISTE, TON_GRAVITE, montantCourt } from "@/components/audit-interne/blocs";
import { ListeCorrections } from "@/components/audit-interne/corrections";
import { FormulaireCorrection } from "@/components/audit-interne/formulaires";
import { BoutonJustifier, BoutonRetirerJustification } from "@/components/audit-interne/justification";
import { EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { membresEntreprise } from "@/modules/archives/requetes";
import { sessionAudit } from "@/modules/audit-interne/acces";
import { DOMAINES, GRAVITES, ORGANISMES, controleDe } from "@/modules/audit-interne/regles";
import { constatsDe, correctionsDe } from "@/modules/audit-interne/requetes";
import { ajouterJours, jourLocal } from "@/modules/presences/calcul";

type Params = { params: Promise<{ cle: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  return { title: controleDe((await params).cle)?.titre ?? "Audit interne" };
}

const ELEMENTS_MAX = 200;
const ETATS = { conforme: ["Rien à corriger", "Tout ce que l'application a lu est en ordre."], rien: ["Rien à contrôler", "Aucune pièce de ce type n'est encore enregistrée."] } as const;

export default async function PageControle({ params }: Params) {
  const { cle } = await params;
  const d = controleDe(cle);
  if (!d) notFound();
  const { session, acteur } = await sessionAudit();
  if (!acteur.auditer) redirect("/audit/corrections");
  const org = session.organizationId;
  const aujourdhui = jourLocal(new Date());
  const [[c], membres] = await Promise.all([constatsDe(org, aujourdhui, [cle]), membresEntreprise(org)]);
  // Une règle d'un autre pays.
  if (!c) notFound();
  const corrections = (await correctionsDe(org, acteur, aujourdhui, [c])).filter((x) => x.sujet === cle);
  return (
    <>
      <Link href="/audit" className="mb-2 inline-block text-sm text-marque-600 hover:underline print:hidden">
        ← Constats
      </Link>
      <EnTetePage titre={d.titre} sousTitre={`${ORGANISMES[d.organisme]} · ${DOMAINES[d.domaine]}`} actions={<FormulaireCorrection sujet={cle} texte={d.remede} membres={membres} echeance={ajouterJours(aujourdhui, 15)} />} />
      <section className="mb-5 max-w-3xl space-y-2">
        <p>
          <Pastille ton={TON_GRAVITE[d.gravite]}>{GRAVITES[d.gravite]}</Pastille>
        </p>
        <p className="text-sm">
          <strong>Le risque.</strong> {d.risque}
        </p>
        <p className="text-sm">
          <strong>Ce qu&apos;il faut faire.</strong> {d.remede}
        </p>
        {d.base && <BaseLegale base={d.base} />}
      </section>

      {c.raison && <EtatVide titre={c.etat === "panne" ? "Contrôle illisible" : "Non contrôlé"} message={c.raison} />}
      {(c.etat === "conforme" || c.etat === "rien") && <EtatVide titre={ETATS[c.etat][0]} message={ETATS[c.etat][1]} />}
      {c.cibles.length > 0 && (
        <>
          <h2 className="mb-2 text-base font-semibold">{`À corriger (${c.cibles.length}${c.montant !== null ? `, ${montantCourt(c.montant)}` : ""})`}</h2>
          <ul className={LISTE}>
            {c.cibles.slice(0, ELEMENTS_MAX).map((x) => (
              <li key={x.cle} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-60">
                  <p className="font-medium" translate="no">{x.libelle}</p>
                  {x.detail && <p className="text-xs text-[var(--encre-faible)]">{x.detail}</p>}
                </div>
                {typeof x.montant === "number" && <p className="chiffres text-sm font-semibold">{montantCourt(x.montant)}</p>}
                <div className="actions-ligne flex flex-wrap gap-2 print:hidden">
                  {x.lien && (
                    <Link href={x.lien} className="flex h-8 items-center rounded-lg bg-marque-600 px-2.5 text-xs font-semibold text-white hover:bg-marque-700">
                      Corriger
                    </Link>
                  )}
                  <BoutonJustifier controle={cle} cible={x.cle} libelle={x.libelle} />
                </div>
              </li>
            ))}
          </ul>
          {c.cibles.length > ELEMENTS_MAX && <p className="mt-2 text-sm text-[var(--encre-douce)]">{`Et ${c.cibles.length - ELEMENTS_MAX} autres, affichés une fois ceux-ci traités.`}</p>}
        </>
      )}
      {c.justifiees.length > 0 && (
        <>
          <h2 className="mb-2 mt-6 text-base font-semibold">{`Justifiés (${c.justifiees.length})`}</h2>
          <ul className={LISTE}>
            {c.justifiees.map((x) => (
              <li key={x.cle} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1 basis-60" translate="no">
                  <p className="font-medium">{x.libelle}</p>
                  <p className="text-sm text-[var(--encre-douce)]">{`« ${x.motif} »${x.par ? `, ${x.par}` : ""}`}</p>
                </div>
                <BoutonRetirerJustification controle={cle} cible={x.cle} />
              </li>
            ))}
          </ul>
        </>
      )}
      {corrections.length > 0 && (
        <>
          <h2 className="mb-2 mt-6 text-base font-semibold">Corrections confiées</h2>
          <ListeCorrections liste={corrections} acteur={acteur} membres={membres} />
        </>
      )}
    </>
  );
}
