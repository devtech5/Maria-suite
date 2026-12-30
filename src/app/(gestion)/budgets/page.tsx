import type { Metadata } from "next";
import Link from "next/link";

import { ChoixExercice, Consommation, StatutDuBudget } from "@/components/budgets/apparence";
import { PreparerBudget } from "@/components/budgets/gestes";
import { CarteIndicateur, EnTetePage, EtatVide, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { accesBudgets } from "@/modules/budgets/acces";
import { budgetsDe, departements } from "@/modules/budgets/budgets";
import { depensesDepartements } from "@/modules/budgets/depenses";
import { exerciceChoisi, exercicesProposes, preparePour, tauxConsomme, totalLignes, voitTousLesBudgets } from "@/modules/budgets/regles";

export const metadata: Metadata = { title: "Budgets" };

/** Les budgets de l'exercice : tous pour la direction et la comptabilité, le sien pour un département. */
export default async function PageBudgets({ searchParams }: PageProps<"/budgets">) {
  const { session, acteur, departement } = await accesBudgets();
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const exercice = exerciceChoisi((await searchParams).exercice, aujourdhui);
  const tous = voitTousLesBudgets(acteur);
  const [budgets, depenses, services] = await Promise.all([
    budgetsDe(session.organizationId, acteur, exercice),
    tous || departement ? depensesDepartements(session.organizationId, exercice, tous ? {} : { serviceId: departement!.id }) : [],
    departements(session.organizationId),
  ]);
  const vivants = budgets.filter((b) => b.statut !== "rejete");
  const sansBudget = services.filter((s) => (tous || s.id === departement?.id) && !vivants.some((b) => b.serviceId === s.id));
  const realiseDe = (serviceId: string) => totalLignes(depenses.filter((d) => d.serviceId === serviceId));
  const valides = vivants.filter((b) => b.statut === "valide");
  const totalValide = valides.reduce((s, b) => s + b.total, 0);
  const realiseValide = valides.reduce((s, b) => s + realiseDe(b.serviceId), 0);
  const enAttente = vivants.filter((b) => b.statut === "soumis" || b.statut === "valide_direction");
  const taux = tauxConsomme(totalValide, realiseValide);

  return (
    <>
      <EnTetePage
        titre={`Budgets ${exercice}`}
        sousTitre={tous ? "Chaque département prépare le sien ; la direction valide, puis la comptabilité." : (departement?.libelle ?? undefined)}
        actions={<PreparerBudget departements={sansBudget.filter((s) => preparePour(acteur, s.id))} exercice={exercice} />}
      />
      <ChoixExercice annees={exercicesProposes(aujourdhui)} courante={exercice} lien={(a) => `/budgets?exercice=${a}`} />

      {!tous && !departement ? (
        <EtatVide titre="Votre fiche n'a pas de département" message="Demandez aux ressources humaines de renseigner votre service dans le Personnel : le budget de votre département s'ouvrira ici." />
      ) : (
        <>
          {tous && (
            <section className="mb-5 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
              <CarteIndicateur libelle="Budgets validés" valeur={fmt(totalValide)} unite={symboleCourt()} precision={`${valides.length} département${valides.length > 1 ? "s" : ""} sur ${services.length}`} />
              <CarteIndicateur
                libelle="En cours de validation"
                valeur={fmt(enAttente.reduce((s, b) => s + b.total, 0))}
                unite={symboleCourt()}
                ton={enAttente.length > 0 ? "alerte" : "neutre"}
                precision={`${enAttente.length} budget${enAttente.length > 1 ? "s" : ""}`}
              />
              <CarteIndicateur libelle="Dépensé" valeur={fmt(realiseValide)} unite={symboleCourt()} ton={realiseValide > totalValide ? "danger" : "neutre"} precision={taux === null ? "Sur les budgets validés" : `${taux} % des budgets validés`} />
              <CarteIndicateur libelle="Sans budget" valeur={fmt(sansBudget.length)} ton={sansBudget.length > 0 ? "alerte" : "valide"} precision={`département${sansBudget.length > 1 ? "s" : ""}`} />
            </section>
          )}

          {budgets.length === 0 ? (
            <EtatVide titre={`Aucun budget pour ${exercice}`} message="Listez les dépenses prévues sur l'année, poste par poste, puis soumettez-les à la direction." />
          ) : (
            <Tableau>
              <thead>
                <tr>
                  <Th>Département</Th>
                  <Th>Étape</Th>
                  <Th aligne="droite">Prévu</Th>
                  <Th aligne="droite">Dépensé</Th>
                  <Th>Consommé</Th>
                </tr>
              </thead>
              <tbody>
                {budgets.map((b) => (
                  <tr key={b.id} className="hover:bg-[var(--surface-creuse)]">
                    <Td fort>
                      <Link href={`/budgets/${b.id}`} className="text-marque-600 hover:underline">
                        {b.departement}
                      </Link>
                      {b.numero && <span className="chiffres block text-xs font-normal text-[var(--encre-faible)]">{b.numero}</span>}
                    </Td>
                    <Td>
                      <StatutDuBudget statut={b.statut} />
                    </Td>
                    <Td aligne="droite" chiffres>
                      {fmt(b.total)} {symboleCourt()}
                    </Td>
                    <Td aligne="droite" chiffres>
                      {b.statut === "rejete" ? "—" : `${fmt(realiseDe(b.serviceId))} ${symboleCourt()}`}
                    </Td>
                    <Td>{b.statut === "rejete" ? "—" : <Consommation prevu={b.total} realise={realiseDe(b.serviceId)} />}</Td>
                  </tr>
                ))}
              </tbody>
            </Tableau>
          )}
          {tous && sansBudget.length > 0 && budgets.length > 0 && (
            <p className="mt-3 text-sm text-[var(--encre-douce)]">
              <strong className="font-semibold">Sans budget {exercice} :</strong> {sansBudget.map((s) => s.libelle).join(", ")}.
            </p>
          )}
        </>
      )}
    </>
  );
}
