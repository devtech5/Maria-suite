import type { Metadata } from "next";
import Link from "next/link";

import { FormulaireSortie, ListeSorties } from "@/components/comptabilite/cessions";
import { FormulairePlan, GesteDotations } from "@/components/comptabilite/immobilisations";
import { CarteIndicateur, EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { droitsActifs } from "@/lib/droits/garde";
import { fmt, fmtCompact, fmtDateIso, fmtEntier } from "@/lib/format";
import { actifsSansPlan, dotationsPassees, ecartsImmobilisations, immobilisationsDe } from "@/modules/comptabilite/amortissements";
import { CATEGORIES_IMMOBILISATION, finAmortissement } from "@/modules/comptabilite/amortissements-regles";
import { cessionsDe } from "@/modules/comptabilite/cessions";
import { prixConseille, valeurNetteAuJour } from "@/modules/comptabilite/cessions-regles";
import { listerComptes } from "@/modules/tresorerie/requetes";
import { symboleCourt, symboleDevise } from "@/lib/reglages";

export const metadata: Metadata = { title: "Immobilisations" };

const LISTE = "divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm";
const LIGNE = "flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3";

/** Les biens de l'entreprise, leur usure et la dotation de chaque exercice. */
export default async function PageImmobilisations({ searchParams }: { searchParams: Promise<{ exercice?: string }> }) {
  const session = await exigerEntreprise();
  const org = session.organizationId;
  const annee = new Date().getUTCFullYear();
  const { exercice: demande } = await searchParams;
  const exercice = demande && /^20\d{2}$/.test(demande) && Number(demande) <= annee ? demande : String(annee);
  const [biens, sansPlan, passees, droits, sorties, tresorerie] = await Promise.all([immobilisationsDe(org, exercice), actifsSansPlan(org), dotationsPassees(org), droitsActifs(), cessionsDe(org), listerComptes(org)]);
  const ecarts = await ecartsImmobilisations(org, exercice, biens);
  const gerer = droits.has("comptabilite.ecriture.enregistrer");
  const cloturer = droits.has("comptabilite.exercice.cloturer");
  const auBilan = biens.filter((b) => b.plan.miseEnService <= `${exercice}-12-31` && !(b.plan.sortieLe && b.plan.sortieLe <= `${exercice}-12-31`));
  const brut = auBilan.reduce((s, b) => s + b.plan.valeur, 0);
  const cumul = auBilan.reduce((s, b) => s + b.cumul, 0);
  const dotation = biens.reduce((s, b) => s + b.dotation, 0);
  const passee = passees.find((p) => p.exercice === exercice);
  const jour = new Date().toISOString().slice(0, 10);
  const comptes = tresorerie.filter((c) => c.actif).map((c) => ({ id: c.id, nom: c.nom }));
  const uses = biens.filter((b) => !b.plan.sortieLe && finAmortissement(b.plan) <= jour);
  const termine = Number(exercice) < annee;

  return (
    <>
      <EnTetePage
        titre="Immobilisations"
        sousTitre="Valeur des équipements, usure et dotations aux amortissements"
        actions={
          <Link href={`/rapports/tableau-immobilisations?au=${exercice}-12-31`} className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
            Imprimer le tableau
          </Link>
        }
      />

      <nav aria-label="Exercice" className="mb-4 flex flex-wrap gap-2">
        {[annee - 2, annee - 1, annee].map((a) => (
          <Link
            key={a}
            href={`/comptabilite/immobilisations?exercice=${a}`}
            aria-current={String(a) === exercice ? "page" : undefined}
            className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${String(a) === exercice ? "border-marque-600 bg-marque-600 text-white" : "border-[var(--filet)] bg-[var(--surface)]"}`}
          >
            {a}
          </Link>
        ))}
      </nav>

      <section className="mb-5 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <CarteIndicateur libelle="Valeur d'acquisition" valeur={fmtCompact(brut)} unite={symboleDevise()} precision={`${auBilan.length} bien${auBilan.length > 1 ? "s" : ""} fin ${exercice}`} />
        <CarteIndicateur libelle="Amortissements cumulés" valeur={fmtCompact(cumul)} unite={symboleDevise()} precision={`Au 31/12/${exercice}`} />
        <CarteIndicateur libelle="Valeur nette" valeur={fmtCompact(brut - cumul)} unite={symboleDevise()} ton="valide" precision="Ce que valent encore les biens" />
        <CarteIndicateur
          libelle={`Dotation ${exercice}`}
          valeur={fmtCompact(dotation)}
          unite={symboleDevise()}
          ton={passee ? "valide" : termine && dotation > 0 ? "alerte" : "neutre"}
          precision={passee ? `Passée, écriture ${passee.ecriture}` : termine ? "Pas encore passée" : "Se passe à la fin de l'exercice"}
        />
      </section>

      {ecarts.length > 0 && (
        <div role="status" className="mb-5 rounded-xl border-l-4 border-or-500 bg-alerte-50 px-4 py-3 text-sm text-alerte-600">
          <strong className="font-semibold">La comptabilité ne porte pas la même valeur que les plans.</strong> Vérifiez que l&apos;achat est bien au compte d&apos;immobilisation avant de passer les dotations.
          <ul className="mt-1.5 space-y-0.5">
            {ecarts.map((e) => (
              <li key={e.compte}>
                {e.compte} {e.libelle} : {fmt(e.plans)} {symboleCourt()} dans les plans, {fmt(e.comptabilite)} {symboleCourt()} en comptabilité.
              </li>
            ))}
          </ul>
        </div>
      )}

      {uses.length > 0 && (
        <section className="mb-7">
          <h2 className="text-base font-semibold">Arrivés en fin d&apos;amortissement</h2>
          <p className="mb-2 mt-0.5 text-sm text-[var(--encre-douce)]">Leur durée est écoulée : gardez-les tant qu&apos;ils servent, ou mettez-les en vente.</p>
          <ul className={LISTE}>
            {uses.map((b) => (
              <li key={b.planId} className={LIGNE}>
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-sm font-semibold">
                    <span className="chiffres">{b.code}</span> {b.designation}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--encre-faible)]">
                    Acheté {fmt(b.plan.valeur)} {symboleCourt()} · amorti depuis le {fmtDateIso(finAmortissement(b.plan))}
                  </p>
                </div>
                <p className="chiffres text-right text-sm">
                  <span className="block text-xs text-[var(--encre-faible)]">Prix conseillé, bon état</span>
                  <span className="font-semibold">
                    {fmt(prixConseille(b.plan, jour, "bon"))} {symboleCourt()}
                  </span>
                </p>
                {gerer && <FormulaireSortie bien={{ planId: b.planId, nom: `${b.code} ${b.designation}`, plan: extrairePlan(b.plan) }} comptes={comptes} jour={jour} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-base font-semibold">Biens amortis</h2>
        {cloturer && (passee || (termine && dotation > 0)) && <GesteDotations key={`${exercice}-${Boolean(passee)}`} exercice={exercice} passees={Boolean(passee)} montant={dotation} />}
      </div>
      {biens.length === 0 ? (
        <EtatVide titre="Aucun plan d'amortissement" message="Établissez le plan de chaque équipement de la liste ci-dessous. Un équipement absent s'ajoute d'abord dans Actifs / Biens." />
      ) : (
        <ul className={LISTE}>
          {biens.map((b) => (
            <li key={b.planId} className={LIGNE}>
              <div className="min-w-0 flex-1 basis-60">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  <span className="chiffres">{b.code}</span> {b.designation}
                  {b.plan.sortieLe && <Pastille>Sorti le {fmtDateIso(b.plan.sortieLe)}</Pastille>}
                </p>
                <p className="mt-0.5 text-xs text-[var(--encre-faible)]">
                  {CATEGORIES_IMMOBILISATION[b.categorie].libelle} · {fmt(b.plan.valeur)} {symboleCourt()} · en service le {fmtDateIso(b.plan.miseEnService)} · {b.plan.dureeMois / 12 === 1 ? "1 an" : `${fmtEntier(b.plan.dureeMois / 12)} ans`}
                </p>
                {!b.plan.sortieLe && (
                  <p className="mt-0.5 text-xs text-[var(--encre-douce)]">
                    Vaut aujourd&apos;hui {fmt(valeurNetteAuJour(b.plan, jour))} {symboleCourt()} · amorti le {fmtDateIso(finAmortissement(b.plan))}
                  </p>
                )}
              </div>
              <dl className="chiffres grid w-full grid-cols-3 gap-4 text-right text-sm sm:w-auto sm:min-w-96">
                {[
                  { l: `Dotation ${exercice}`, m: b.dotation },
                  { l: "Cumul", m: b.cumul },
                  { l: "Valeur nette", m: b.valeurNette },
                ].map((x) => (
                  <div key={x.l}>
                    <dt className="text-xs text-[var(--encre-faible)]">{x.l}</dt>
                    <dd className="font-semibold">{fmt(x.m)}</dd>
                  </div>
                ))}
              </dl>
              {gerer && !sorties.some((c) => c.planId === b.planId && !c.annuleeLe) && (
                <div className="actions-ligne flex flex-wrap gap-2">
                  <FormulairePlan initial={{ actifId: b.actifId, nom: `${b.code} ${b.designation}`, categorie: b.categorie, valeur: b.plan.valeur, miseEnService: b.plan.miseEnService, plan: extrairePlan(b.plan) }} />
                  {!b.plan.sortieLe && <FormulaireSortie bien={{ planId: b.planId, nom: `${b.code} ${b.designation}`, plan: extrairePlan(b.plan) }} comptes={comptes} jour={jour} />}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {sorties.length > 0 && (
        <section className="mt-7">
          <h2 className="mb-2 text-base font-semibold">Ventes et sorties</h2>
          <ListeSorties
            sorties={sorties.map(({ id, numero, motif, sortieLe, acquereur, precision, valeur, cumul, prixConseille, prixHt, taxe, encaisseeLe, annuleeLe, motifAnnulation, code, designation }) => ({ id, numero, motif, sortieLe, acquereur, precision, valeur, cumul, prixConseille, prixHt, taxe, encaisseeLe, annulee: annuleeLe !== null, motifAnnulation, code, designation }))}
            comptes={comptes}
            jour={jour}
            gerer={gerer}
          />
        </section>
      )}

      {sansPlan.length > 0 && (
        <section className="mt-7">
          <h2 className="text-base font-semibold">Équipements sans plan</h2>
          <p className="mb-2 mt-0.5 text-sm text-[var(--encre-douce)]">Un petit matériel passé en charge n&apos;a pas besoin de plan.</p>
          <ul className={LISTE}>
            {sansPlan.map((a) => (
              <li key={a.id} className={LIGNE}>
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-sm font-semibold">
                    <span className="chiffres">{a.code}</span> {a.designation}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--encre-faible)]">
                    {a.valeur > 0 ? `${fmt(a.valeur)} ${symboleCourt()}` : "Valeur inconnue"}
                    {a.acquisLe ? ` · acquis le ${fmtDateIso(a.acquisLe)}` : ""}
                  </p>
                </div>
                {gerer && <FormulairePlan initial={{ actifId: a.id, nom: `${a.code} ${a.designation}`, categorie: a.categorie, valeur: a.valeur, miseEnService: a.acquisLe, plan: null }} />}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Les seuls champs du plan que le formulaire lit : une ligne de base ne passe pas entière au navigateur. */
function extrairePlan(p: Awaited<ReturnType<typeof immobilisationsDe>>[number]["plan"]) {
  const { valeur, valeurResiduelle, miseEnService, dureeMois, repriseExercice, cumulAnterieur, sortieLe } = p;
  return { valeur, valeurResiduelle, miseEnService, dureeMois, repriseExercice, cumulAnterieur, sortieLe };
}
