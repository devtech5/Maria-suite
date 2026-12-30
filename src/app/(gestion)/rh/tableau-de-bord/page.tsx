import type { Metadata } from "next";
import Link from "next/link";

import { Anneau, Barres } from "@/components/ui/graphiques";
import { CarteIndicateur, EnTetePage, EtatVide, Pastille } from "@/components/ui/primitives";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { fmt, fmtEntier } from "@/lib/format";
import { libelleMois } from "@/lib/series-mensuelles";
import { accesPaie } from "@/modules/paie/acces";
import { listerSalaries } from "@/modules/personnes/requetes";
import { dureeLisible, indicateursRh, joursEntre } from "@/modules/personnes/tableau-rh";
import { chiffresRhDuJour } from "@/modules/personnes/tableau-rh-donnees";
import { jourLocal } from "@/modules/presences/calcul";
import { symboleDevise } from "@/lib/reglages";

export const metadata: Metadata = { title: "Tableau de bord RH" };

const CARTE = "rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 sm:p-5";
const date = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Tableau de bord RH : l'effectif d'un coup d'œil — répartition par contrat,
 * service, sexe, ancienneté et âge, embauches des douze derniers mois,
 * échéances de contrats et de périodes d'essai, congés du jour. Cartes
 * blanches, la couleur ne porte que sur le chiffre. La masse salariale ne
 * s'affiche qu'à qui a accès à la paie.
 */
export default async function TableauDeBordRh() {
  const session = await exigerEntreprise();
  const aujourdhui = jourLocal(new Date());
  const [salaries, paie, dossiers, jour] = await Promise.all([
    listerSalaries(session.organizationId),
    accesPaie(),
    peut("personnes.dossier.consulter"),
    chiffresRhDuJour(session.organizationId, aujourdhui),
  ]);
  const ind = indicateursRh(salaries, aujourdhui);

  if (salaries.length === 0) {
    return (
      <>
        <EnTetePage titre="Tableau de bord RH" />
        <EtatVide titre="Aucun collaborateur en poste" message="Le tableau de bord se remplit dès que les fiches des collaborateurs sont saisies dans l'onglet Collaborateurs." />
      </>
    );
  }

  // Ce qui demande une action dans les 60 jours : fins de CDD, de stage, de période d'essai.
  const echeances = salaries
    .flatMap((s) => {
      const lignes: { id: string; nom: string; poste: string; quoi: string; jour: string; jours: number }[] = [];
      if (s.contrat !== "cdi" && s.fin) {
        const j = joursEntre(aujourdhui, s.fin);
        if (j <= 60) lignes.push({ id: s.id, nom: s.nom, poste: s.poste, quoi: s.contrat === "stage" ? "Fin de stage" : s.contrat === "essai" ? "Fin d'essai" : "Fin de CDD", jour: s.fin, jours: j });
      }
      if (s.finPeriodeEssai && s.finPeriodeEssai >= aujourdhui) {
        const j = joursEntre(aujourdhui, s.finPeriodeEssai);
        if (j <= 60) lignes.push({ id: s.id, nom: s.nom, poste: s.poste, quoi: "Fin de période d'essai", jour: s.finPeriodeEssai, jours: j });
      }
      return lignes;
    })
    .sort((a, b) => a.jours - b.jours)
    .slice(0, 12);

  return (
    <>
      <EnTetePage titre="Tableau de bord RH" sousTitre={`Effectif en poste au ${date(aujourdhui)}`} />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <CarteIndicateur libelle="Effectif" valeur={fmtEntier(ind.effectif)} precision={`${ind.femmes} femmes · ${ind.hommes} hommes${ind.sexeInconnu ? ` · ${ind.sexeInconnu} non renseigné` : ""}`} href="/rh" />
        <CarteIndicateur libelle="Embauches cette année" valeur={fmtEntier(ind.embauchesAnnee)} ton={ind.embauchesAnnee > 0 ? "valide" : "neutre"} />
        <CarteIndicateur libelle="En congé aujourd'hui" valeur={fmtEntier(jour.enConge)} precision={jour.congesEnAttente > 0 ? `${jour.congesEnAttente} demande(s) en attente` : "Aucune demande en attente"} ton={jour.congesEnAttente > 0 ? "alerte" : "neutre"} href="/presences" />
        <CarteIndicateur libelle="Ancienneté moyenne" valeur={dureeLisible(ind.ancienneteMoyenneMois)} precision={ind.ageMoyen !== null ? `Âge moyen : ${ind.ageMoyen} ans` : undefined} />
        <CarteIndicateur libelle="Contrats à échéance (60 j)" valeur={fmtEntier(ind.echeances60)} ton={ind.echeances60 > 0 ? "alerte" : "valide"} precision={ind.contratsExpires > 0 ? `${ind.contratsExpires} terme(s) dépassé(s)` : "CDD, stages et essais"} />
        <CarteIndicateur libelle="Périodes d'essai en cours" valeur={fmtEntier(ind.essaisEnCours)} ton={ind.essais30 > 0 ? "alerte" : "neutre"} precision={ind.essais30 > 0 ? `${ind.essais30} se termine(nt) sous 30 jours` : undefined} />
        <CarteIndicateur libelle="Sans numéro CNPS" valeur={fmtEntier(ind.sansCnps)} ton={ind.sansCnps > 0 ? "danger" : "valide"} precision="Aucune déclaration possible sans lui" />
        {paie ? (
          <CarteIndicateur libelle="Masse salariale de base" valeur={fmt(ind.masseSalariale)} unite={symboleDevise()} precision="Salaires de base mensuels bruts" href="/paie" />
        ) : (
          dossiers && <CarteIndicateur libelle="Contrats à signer" valeur={fmtEntier(jour.contratsASigner)} ton={jour.contratsASigner > 0 ? "alerte" : "valide"} href="/rh/contrats" />
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <section className={CARTE}>
          <h2 className="mb-4 text-sm font-semibold">Répartition par contrat</h2>
          <Anneau
            titre="Collaborateurs par type de contrat"
            unite="collaborateurs"
            parts={[
              { libelle: "CDI", valeur: ind.parContrat.cdi },
              { libelle: "CDD", valeur: ind.parContrat.cdd },
              { libelle: "Essai", valeur: ind.parContrat.essai },
              { libelle: "Stage", valeur: ind.parContrat.stage },
            ]}
          />
        </section>
        <section className={CARTE}>
          <h2 className="mb-4 text-sm font-semibold">Femmes et hommes</h2>
          <Anneau
            titre="Collaborateurs par sexe"
            unite="collaborateurs"
            parts={[
              { libelle: "Femmes", valeur: ind.femmes },
              { libelle: "Hommes", valeur: ind.hommes },
              { libelle: "Non renseigné", valeur: ind.sexeInconnu },
            ]}
          />
        </section>
        <section className={CARTE}>
          <h2 className="mb-4 text-sm font-semibold">Embauches, douze derniers mois</h2>
          <Barres titre="Embauches par mois" unite="embauches" etiquettes={ind.embauches.map((e) => libelleMois(e.mois))} valeurs={ind.embauches.map((e) => e.valeur)} />
        </section>
        <section className={`${CARTE} lg:col-span-2`}>
          <h2 className="mb-4 flex items-center justify-between gap-3 text-sm font-semibold">
            Effectif par service
            <Link href="/rh/organigramme" className="text-xs font-semibold text-marque-600 hover:underline">
              Voir l&apos;organigramme
            </Link>
          </h2>
          <ul className="space-y-2.5">
            {ind.parService.map((s) => (
              <li key={s.libelle} className="grid grid-cols-[minmax(0,12rem)_1fr_2.5rem] items-center gap-3 text-sm">
                <span className="truncate text-[var(--encre-douce)]">{s.libelle}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-ardoise-100">
                  <span className="block h-full rounded-full bg-nuit" style={{ width: `${Math.max(4, Math.round((s.valeur * 100) / Math.max(1, ind.parService[0].valeur)))}%` }} />
                </span>
                <span className="chiffres text-right font-semibold">{s.valeur}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className={CARTE}>
          <h2 className="mb-4 text-sm font-semibold">Ancienneté</h2>
          <Barres titre="Collaborateurs par ancienneté" unite="collaborateurs" etiquettes={ind.anciennete.map((a) => a.libelle)} valeurs={ind.anciennete.map((a) => a.valeur)} />
        </section>
        <section className={`${CARTE} lg:col-span-2`}>
          <h2 className="mb-3 text-sm font-semibold">Échéances des 60 prochains jours</h2>
          {echeances.length === 0 ? (
            <p className="text-sm text-[var(--encre-faible)]">Aucune fin de contrat, de stage ou de période d&apos;essai dans les 60 jours.</p>
          ) : (
            <ul className="divide-y divide-[var(--filet)]">
              {echeances.map((e) => (
                <li key={`${e.id}-${e.quoi}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0">
                    <Link href={`/rh/salaries/${e.id}`} className="font-semibold hover:underline">
                      {e.nom}
                    </Link>
                    <span className="block text-xs text-[var(--encre-faible)]">
                      {e.poste} · {e.quoi}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="chiffres text-[var(--encre-douce)]">{date(e.jour)}</span>
                    <Pastille ton={e.jours < 0 ? "danger" : e.jours <= 15 ? "alerte" : "neutre"}>{e.jours < 0 ? `dépassé de ${-e.jours} j` : e.jours === 0 ? "aujourd'hui" : `dans ${e.jours} j`}</Pastille>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className={CARTE}>
          <h2 className="mb-4 text-sm font-semibold">Pyramide des âges</h2>
          {ind.ages.every((a) => a.valeur === 0) ? (
            <p className="text-sm text-[var(--encre-faible)]">Aucune date de naissance renseignée.</p>
          ) : (
            <Barres titre="Collaborateurs par tranche d'âge" unite="collaborateurs" etiquettes={ind.ages.map((a) => a.libelle)} valeurs={ind.ages.map((a) => a.valeur)} />
          )}
        </section>
      </div>
    </>
  );
}
