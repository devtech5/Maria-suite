import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Consommation, StatutDuBudget } from "@/components/budgets/apparence";
import { DecisionsBudget, EditeurBudget } from "@/components/budgets/gestes";
import { EnTeteImpression, PiedImpression } from "@/components/impression/impression-ecran";
import { BoutonImprimer } from "@/components/ui/bouton-imprimer";
import { CarteIndicateur, EnTetePage, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmt, fmtDateIso } from "@/lib/format";
import { identiteEntreprise } from "@/lib/identite";
import { accesBudgets } from "@/modules/budgets/acces";
import { budgetPour } from "@/modules/budgets/budgets";
import { depensesDepartements } from "@/modules/budgets/depenses";
import { ACTIONS_BUDGET, ORDRE_POSTES_BUDGET, POSTES_BUDGET, SOURCES_DEPENSE, etatConsommation, gestesBudget, suivreBudget, tauxConsomme, totalLignes, type StatutBudget } from "@/modules/budgets/regles";
import { fuseauEntreprise, symboleCourt } from "@/lib/reglages";

export const metadata: Metadata = { title: "Budget du département" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const signe = (n: number) => (n < 0 ? `− ${fmt(-n)}` : fmt(n));
const quand = (d: Date) => d.toLocaleString("fr-FR", { timeZone: fuseauEntreprise(), dateStyle: "short", timeStyle: "short" });
const DEPENSES_AFFICHEES = 50;

/** Étapes franchies à chaque statut, sur les trois du circuit. */
const FRANCHIES: Record<StatutBudget, number> = { brouillon: 0, a_corriger: 0, rejete: 0, soumis: 1, valide_direction: 2, valide: 3 };
const CIRCUIT = ["Département", "Direction (PDG)", "Comptabilité"];

export default async function PageBudget({ params }: PageProps<"/budgets/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { session, acteur } = await accesBudgets();
  const org = session.organizationId;
  const trouve = await budgetPour(org, acteur, id);
  if (!trouve) notFound();
  const { budget, etapes } = trouve;
  const [depenses, precedentes, identite] = await Promise.all([
    depensesDepartements(org, budget.exercice, { serviceId: budget.serviceId }),
    depensesDepartements(org, budget.exercice - 1, { serviceId: budget.serviceId }),
    identiteEntreprise(org),
  ]);
  const gestes = gestesBudget(budget, acteur);
  const suivi = suivreBudget(budget.lignes, depenses);
  const realise = totalLignes(depenses);
  const avant = totalLignes(precedentes);
  const avantDe = (poste: string) => totalLignes(precedentes.filter((d) => d.poste === poste));
  const franchies = FRANCHIES[budget.statut];
  const taux = tauxConsomme(budget.total, realise);

  return (
    <>
      <EnTeteImpression identite={identite} />
      <p className="mb-2 text-sm print:hidden">
        <Link href={`/budgets?exercice=${budget.exercice}`} className="text-marque-600 hover:underline">
          ← Budgets {budget.exercice}
        </Link>
      </p>
      <EnTetePage
        titre={`Budget ${budget.exercice} · ${budget.departement}`}
        sousTitre={budget.numero ?? "Pas encore soumis"}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <StatutDuBudget statut={budget.statut} />
            <span className="print:hidden">
              <BoutonImprimer />
            </span>
          </div>
        }
      />

      <ol className="mb-5 grid grid-cols-3 gap-2" aria-label="Circuit de validation">
        {CIRCUIT.map((etape, i) => (
          <li key={etape} aria-current={i === franchies && budget.statut !== "rejete" ? "step" : undefined} className={`border-t-4 pt-2 text-sm ${i < franchies ? "border-valide-600" : i === franchies && budget.statut !== "rejete" ? "border-or" : "border-[var(--filet)]"}`}>
            <span className="font-semibold">
              {i + 1}. {etape}
            </span>
            <span className="block text-xs text-[var(--encre-faible)]">{i < franchies ? (i === 0 ? "Soumis" : "Validé") : i === franchies && budget.statut !== "rejete" ? "En cours" : "—"}</span>
          </li>
        ))}
      </ol>

      {budget.motif && (
        <p role="status" className="mb-5 rounded-xl border-l-4 border-danger-500 bg-danger-50 px-4 py-3 text-sm text-danger-600">
          <strong className="font-semibold">{budget.statut === "rejete" ? "Rejeté : " : "À corriger : "}</strong>
          {budget.motif}
        </p>
      )}

      <DecisionsBudget id={id} version={budget.version} actions={gestes.actions} total={budget.total} />

      <section className="mb-6 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <CarteIndicateur libelle="Prévu" valeur={fmt(budget.total)} unite={symboleCourt()} precision={`${budget.lignes.length} ligne${budget.lignes.length > 1 ? "s" : ""}`} />
        <CarteIndicateur libelle="Dépensé" valeur={fmt(realise)} unite={symboleCourt()} ton={etatConsommation(budget.total, realise) === "depasse" ? "danger" : "neutre"} precision={taux === null ? undefined : `${taux} % du prévu`} />
        <CarteIndicateur libelle="Reste" valeur={signe(budget.total - realise)} unite={symboleCourt()} ton={realise > budget.total ? "danger" : "valide"} />
        <CarteIndicateur libelle={`Dépensé en ${budget.exercice - 1}`} valeur={fmt(avant)} unite={symboleCourt()} precision="Pour comparer" />
      </section>

      {gestes.modifier ? (
        // La version dans la clé : après un enregistrement, l'éditeur repart de ce qui est en base.
        <EditeurBudget key={budget.version} id={id} version={budget.version} lignes={budget.lignes} note={budget.note} supprimable={gestes.supprimer} />
      ) : (
        <section className="mb-6">
          <h2 className="mb-2 text-base font-semibold">Dépenses prévues</h2>
          {/* En lignes et non en tableau : sur téléphone, le montant sortirait de l'écran. */}
          <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
            {ORDRE_POSTES_BUDGET.flatMap((p) => budget.lignes.filter((l) => l.poste === p)).map((l, i) => (
              <li key={i} className="flex items-start justify-between gap-4 px-4 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block text-xs text-[var(--encre-faible)]">{POSTES_BUDGET[l.poste]}</span>
                  <span className="block">{l.libelle}</span>
                  {l.justification && <span className="block text-xs text-[var(--encre-douce)]">{l.justification}</span>}
                </span>
                <span className="chiffres shrink-0 font-semibold">{fmt(l.montant)} {symboleCourt()}</span>
              </li>
            ))}
          </ul>
          {budget.note && <p className="mt-2 whitespace-pre-line text-sm text-[var(--encre-douce)]">{budget.note}</p>}
        </section>
      )}

      {suivi.length > 0 && (
        <section className="mb-6">
          <h2 className="text-base font-semibold">Prévu et dépensé</h2>
          <p className="mb-2 mt-0.5 text-xs text-[var(--encre-faible)]">Bons de caisse, dépenses payées, avances justifiées et factures fournisseurs, TTC. Sans les salaires ni les dépenses des chantiers.</p>
          <Tableau>
            <thead>
              <tr>
                <Th>Poste</Th>
                <Th aligne="droite">{budget.exercice - 1}</Th>
                <Th aligne="droite">Prévu</Th>
                <Th aligne="droite">Dépensé</Th>
                <Th aligne="droite">Reste</Th>
                <Th>Consommé</Th>
              </tr>
            </thead>
            <tbody>
              {suivi.map((s) => (
                <tr key={s.poste}>
                  <Td>{POSTES_BUDGET[s.poste]}</Td>
                  <Td aligne="droite" chiffres>
                    {fmt(avantDe(s.poste))}
                  </Td>
                  <Td aligne="droite" chiffres>
                    {fmt(s.prevu)}
                  </Td>
                  <Td aligne="droite" chiffres>
                    {fmt(s.realise)}
                  </Td>
                  <Td aligne="droite" chiffres fort>
                    <span className={s.reste < 0 ? "text-danger-600" : ""}>{signe(s.reste)}</span>
                  </Td>
                  <Td>
                    <Consommation prevu={s.prevu} realise={s.realise} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Tableau>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {depenses.length > 0 && (
          <section>
            <h2 className="mb-2 text-base font-semibold">Dépenses de {budget.exercice}</h2>
            <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
              {depenses.slice(0, DEPENSES_AFFICHEES).map((d) => (
                <li key={`${d.source}-${d.id}`} className="flex items-start justify-between gap-4 px-4 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate">{d.libelle}</span>
                    <span className="chiffres block text-xs text-[var(--encre-faible)]">
                      {SOURCES_DEPENSE[d.source]} {d.piece} · {fmtDateIso(d.jour)} · {POSTES_BUDGET[d.poste]}
                    </span>
                  </span>
                  <span className="chiffres shrink-0 font-semibold">{fmt(d.montant)} {symboleCourt()}</span>
                </li>
              ))}
            </ul>
            {depenses.length > DEPENSES_AFFICHEES && <p className="mt-2 text-xs text-[var(--encre-faible)]">Les {DEPENSES_AFFICHEES} plus récentes sur {depenses.length} ; les totaux les comptent toutes.</p>}
          </section>
        )}
        {etapes.length > 0 && (
          <section>
            <h2 className="mb-2 text-base font-semibold">Historique</h2>
            <ol className="divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
              {etapes.map((e) => (
                <li key={e.id} className="px-4 py-2.5 text-sm">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="font-semibold">{ACTIONS_BUDGET[e.action]}</strong>
                    <Pastille>{fmt(e.total)} {symboleCourt()}</Pastille>
                  </span>
                  <span className="block text-xs text-[var(--encre-faible)]">
                    {e.nom} · {quand(e.le)}
                  </span>
                  {e.commentaire && <span className="mt-1 block text-[var(--encre-douce)]">{e.commentaire}</span>}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
      <PiedImpression identite={identite} />
    </>
  );
}
