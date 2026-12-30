import type { Metadata } from "next";
import Link from "next/link";

import { CourbeChiffreAffaires, Evolution, Evolutions, ProjetsEnCours, TablePoles, TableSecteur, Tendance } from "@/components/bilan/blocs";
import { CARTE, Contenu, Lignes } from "@/components/tableaux/socle";
import { fmtCompact, fmtDateIso } from "@/lib/format";
import { moduleOuvert } from "@/lib/modules/garde";
import { sessionBilan } from "@/modules/bilan/acces";
import { bilanGeneral, exercicesDuBilan } from "@/modules/bilan/bilan";
import { CHIFFRES_DE_TETE, commencee, DECOUPAGES, definition, enClair, lireChoix, ORDRE_DECOUPAGES, ORDRE_SECTEURS, SECTEURS, type Choix } from "@/modules/bilan/regles";
import { valeurBilan } from "@/modules/bilan/texte";
import { jourLocal } from "@/modules/presences/calcul";
import { symboleDevise } from "@/lib/reglages";

export const metadata: Metadata = { title: "Bilan" };

function Choisir({ actif, href, children }: { actif: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={actif ? "page" : undefined}
      scroll={false}
      className={`flex h-10 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium ${actif ? "bg-marque-600 text-white" : "bg-[var(--surface)] shadow-[0_1px_2px_rgb(15_34_54/0.06)] hover:text-marque-600"}`}
    >
      {children}
    </Link>
  );
}

/** Le bilan général : l'entreprise d'un seul regard, comparée au point précédent. */
export default async function PageBilan({ searchParams }: PageProps<"/bilan">) {
  const { session, droits, saisir, regler } = await sessionBilan();
  const org = session.organizationId;
  const aujourdhui = jourLocal(new Date());
  const params = await searchParams;
  const choix = lireChoix(params, aujourdhui);
  const [b, exercices] = await Promise.all([bilanGeneral(org, choix.exercice, choix.decoupage, choix.repere, aujourdhui), exercicesDuBilan(org, aujourdhui)]);
  const lien = (c: Partial<Choix>, base = "/bilan") => {
    const v = { ...choix, ...c };
    return `${base}?exercice=${v.exercice}&periode=${v.decoupage}&repere=${v.repere}`;
  };
  const annees = [...new Set([...exercices, choix.exercice])].sort((x, y) => y - x);
  const projets = droits.has("projet.consulter") && moduleOuvert("projet");
  const souligne = "font-semibold underline";

  return (
    <div className="-m-4 min-h-full space-y-4 bg-[var(--surface-creuse)] p-4 lg:-mx-8 lg:-my-6 lg:px-8 lg:py-6 print:m-0 print:min-h-0 print:bg-transparent print:p-0">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Bilan général de l&apos;entreprise</h1>
          <p className="mt-0.5 text-sm text-[var(--encre-douce)]">
            {b.periode.libelle}, {enClair(b.periode)}. Comparé à la période {enClair(b.precedent)}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
        {regler && (
          <Link href="/bilan/acces" className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold hover:text-marque-600">
            Qui voit le bilan
          </Link>
        )}
        <Link href={lien({}, "/imprimer/bilan")} className="h-cible inline-flex items-center rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white hover:bg-marque-700">
          Imprimer ou enregistrer en PDF
        </Link>
        </div>
      </header>

      <div className="space-y-2">
        <nav aria-label="Exercice" className="flex gap-2 overflow-x-auto pb-1">
          {annees.map((a) => (
            <Choisir key={a} actif={a === choix.exercice} href={lien({ exercice: a })}>
              Exercice {a}
            </Choisir>
          ))}
        </nav>
        <nav aria-label="Période" className="flex gap-2 overflow-x-auto pb-1">
          {ORDRE_DECOUPAGES.filter((d) => commencee(choix.exercice, d, aujourdhui)).map((d) => (
            <Choisir key={d} actif={d === choix.decoupage} href={lien({ decoupage: d })}>
              {DECOUPAGES[d].libelle}
            </Choisir>
          ))}
        </nav>
        {choix.decoupage !== "annee" && (
          <nav aria-label="Point de comparaison" className="flex items-center gap-2 overflow-x-auto pb-1">
            <span className="shrink-0 text-sm text-[var(--encre-douce)]">Comparer à</span>
            <Choisir actif={choix.repere === "an"} href={lien({ repere: "an" })}>
              Un an avant
            </Choisir>
            <Choisir actif={choix.repere === "avant"} href={lien({ repere: "avant" })}>
              La période d&apos;avant
            </Choisir>
          </nav>
        )}
      </div>

      {(b.couverture !== "complete" || b.incomplete) && (
        <div role="status" className="rounded-xl border-l-4 border-or bg-alerte-50 px-4 py-3 text-sm text-alerte-600">
          Les données de l&apos;application commencent le {fmtDateIso(b.debutDonnees)}.{" "}
          {b.incomplete && `Les chiffres de la période ${b.periode.libelle.toLowerCase()} ne couvrent donc pas toute la période. `}
          {b.couverture !== "complete" && `Le point précédent est ${b.couverture === "aucune" ? "inconnu" : "incomplet"} : ${b.saisies ? "les chiffres saisis, marqués d'un astérisque, servent de comparaison" : "aucun écart n'est calculé contre lui"}.`}{" "}
          {saisir && choix.decoupage === "annee" && b.couverture !== "complete" && (
            <Link href={`/bilan/chiffres?exercice=${b.precedent.exercice}`} className={souligne}>
              {b.saisies ? `Corriger les chiffres ${b.precedent.exercice} saisis` : `Saisir les chiffres ${b.precedent.exercice}`}
            </Link>
          )}
        </div>
      )}

      <section className={CARTE} aria-label="Tendance générale">
        <Tendance bilan={b} />
      </section>

      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {CHIFFRES_DE_TETE.map((cle) => {
          const c = b.chiffres.find((x) => x.cle === cle)!;
          return (
            <li key={cle} className="min-w-0 rounded-3xl bg-[var(--surface)] p-4 shadow-[0_1px_2px_rgb(15_34_54/0.04),0_8px_24px_rgb(15_34_54/0.06)]">
              <p className="text-xs text-[var(--encre-faible)]">{definition(cle).libelle}</p>
              <p className="chiffres mb-2 mt-1 text-xl font-bold sm:text-2xl">
                {valeurBilan(cle, c.valeur)}
                {definition(cle).unite === "montant" && c.valeur !== null && <span className="ml-1 text-xs font-medium text-[var(--encre-faible)]">{symboleDevise()}</span>}
              </p>
              <Evolution c={c} />
              {c.avant !== null && <p className="chiffres mt-1.5 text-xs text-[var(--encre-faible)]">avant : {valeurBilan(cle, c.avant)}</p>}
            </li>
          );
        })}
      </ul>

      <div className="grid gap-4 xl:grid-cols-6">
        <section className={`${CARTE} xl:col-span-4`}>
          <Contenu titre="Chiffre d'affaires, mois par mois" sousTitre="Factures émises, hors taxes">
            <CourbeChiffreAffaires bilan={b} />
          </Contenu>
        </section>
        <section className={`${CARTE} space-y-6 xl:col-span-2`}>
          <div>
            <h2 className="mb-3 text-sm font-semibold text-valide-600">Ce qui s&apos;améliore</h2>
            <Evolutions chiffres={b.chiffres} sens="mieux" />
          </div>
          <div>
            <h2 className="mb-3 text-sm font-semibold text-danger-600">Ce qui recule</h2>
            <Evolutions chiffres={b.chiffres} sens="moins_bien" />
          </div>
        </section>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        {ORDRE_SECTEURS.map((s) => (
          <section key={s} className={CARTE}>
            <TableSecteur titre={SECTEURS[s]} bilan={b} chiffres={b.chiffres.filter((c) => definition(c.cle).secteur === s)} panne={b.pannes.includes(s)} />
          </section>
        ))}
        <section className={CARTE}>
          <Contenu titre="Meilleurs clients" sousTitre="Chiffre d'affaires hors taxes de la période">
            <Lignes
              lignes={b.meilleursClients.map((c) => ({ id: c.id, titre: c.nom, detail: c.avant === null ? undefined : `avant : ${fmtCompact(c.avant)} ${symboleDevise()}`, valeur: `${fmtCompact(c.montant)} ${symboleDevise()}` }))}
              vide="Aucune facture émise sur la période."
            />
          </Contenu>
        </section>
      </div>

      <section className={CARTE}>
        <Contenu titre="Pôles et services" sousTitre="Ce que chacun a fait et dépensé, hors chantiers et hors paie">
          <TablePoles poles={b.poles} exercice={b.periode.exercice} />
        </Contenu>
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <section className={CARTE}>
          <Contenu titre="Avancement des projets en cours" href={projets ? "/projets" : undefined} lien="Projets">
            <ProjetsEnCours projets={b.enCours} lien={projets} />
          </Contenu>
        </section>
        <section className={CARTE}>
          <Contenu titre="Projets livrés sur la période">
            <Lignes
              lignes={b.livres.map((p) => ({ id: p.id, titre: p.nom, detail: p.client ?? undefined, valeur: fmtDateIso(p.le), href: projets ? `/projets/${p.id}` : undefined }))}
              vide="Aucun projet livré sur la période."
            />
          </Contenu>
        </section>
      </div>

      <p className="text-xs text-[var(--encre-faible)]">
        La tendance compte chaque chiffre jugé pour un, sans pondération. Un montant qui bouge de moins de 2 % est stable.{" "}
        {droits.has("comptabilite.ecriture.consulter") && moduleOuvert("comptabilite") && (
          <>
            Pour l&apos;actif et le passif, ouvrez le{" "}
            <Link href="/comptabilite/etats" className="underline">
              bilan comptable
            </Link>
            .
          </>
        )}
      </p>
    </div>
  );
}
