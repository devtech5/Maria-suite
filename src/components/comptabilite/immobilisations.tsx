"use client";

import { useState } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { reglages, symboleCourt } from "@/lib/reglages";
import { clavierMontant, montantSaisi } from "@/lib/saisie-montant";
import { annulerDotations, enregistrerPlan, passerDotations } from "@/modules/comptabilite/amortissements-actions";
import { CATEGORIES_IMMOBILISATION, ORDRE_CATEGORIES, refusPlan, tableauAmortissement, type CategorieImmobilisation, type PlanAmortissement } from "@/modules/comptabilite/amortissements-regles";

export interface PlanInitial {
  actifId: string;
  nom: string;
  categorie: CategorieImmobilisation;
  valeur: number;
  miseEnService: string | null;
  plan: PlanAmortissement | null;
}

/** Établir ou modifier le plan d'amortissement d'un actif, avec ses annuités au fil de la saisie. */
export function FormulairePlan({ initial }: { initial: PlanInitial }) {
  return (
    <FormulaireRepliable
      libelle={initial.plan ? "Modifier" : "Établir le plan"}
      titre={`Amortissement : ${initial.nom}`}
      presentation="ample"
      variante="discret"
      action={(donnees) => enregistrerPlan(initial.actifId, donnees)}
    >
      <Champs initial={initial} />
    </FormulaireRepliable>
  );
}

const annees = (mois: number) => String(Math.round((mois / 12) * 100) / 100).replace(".", ",");

/** Le Code ivoirien fixe un taux pour l'informatique et les logiciels seulement (article 18) ; ailleurs, l'usage. */
const precisionDuree = (categorie: string): string =>
  reglages().pays === "CI" && (categorie === "informatique" || categorie === "logiciel")
    ? "Le Code général des impôts fixe 50 % par an, soit 2 ans. L'usage du secteur est admis sur option, 5 ans au plus."
    : "Durée d'usage proposée, à confirmer par le comptable.";

function Champs({ initial }: { initial: PlanInitial }) {
  const p = initial.plan;
  const [v, setV] = useState({
    categorie: initial.categorie as string,
    valeur: initial.valeur > 0 ? fmt(initial.valeur) : "",
    valeurResiduelle: p?.valeurResiduelle ? fmt(p.valeurResiduelle) : "",
    miseEnService: p?.miseEnService ?? initial.miseEnService ?? "",
    dureeAnnees: annees(p?.dureeMois ?? CATEGORIES_IMMOBILISATION[initial.categorie].dureeMois),
    repriseExercice: p?.repriseExercice ?? "",
    cumulAnterieur: p?.cumulAnterieur ? fmt(p.cumulAnterieur) : "",
    sortieLe: p?.sortieLe ?? "",
  });
  const champ = (cle: keyof typeof v) => ({ name: cle, value: v[cle], onChange: (e: { target: { value: string } }) => setV((s) => ({ ...s, [cle]: e.target.value })) });
  const plan: PlanAmortissement = {
    valeur: montantSaisi(v.valeur) ?? 0,
    valeurResiduelle: montantSaisi(v.valeurResiduelle) ?? 0,
    miseEnService: v.miseEnService,
    dureeMois: Math.round(Number(v.dureeAnnees.replace(",", ".")) * 12),
    repriseExercice: v.repriseExercice.trim() || null,
    cumulAnterieur: montantSaisi(v.cumulAnterieur) ?? 0,
    sortieLe: v.sortieLe || null,
  };
  const refus = refusPlan(plan);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Catégorie">
          <select
            name="categorie"
            value={v.categorie}
            onChange={(e) => {
              const c = e.target.value as CategorieImmobilisation;
              setV((s) => ({ ...s, categorie: c, dureeAnnees: annees(CATEGORIES_IMMOBILISATION[c].dureeMois) }));
            }}
            className={CLASSE_CHAMP}
          >
            {ORDRE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORIES_IMMOBILISATION[c].libelle} ({CATEGORIES_IMMOBILISATION[c].compte})
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Durée, en années" precision={precisionDuree(v.categorie)}>
          <input {...champ("dureeAnnees")} inputMode="decimal" required className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Valeur d'acquisition HT, F">
          <input {...champ("valeur")} inputMode={clavierMontant()} required className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Mise en service le">
          <input {...champ("miseEnService")} type="date" required className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <details className="mt-4 rounded-lg border border-[var(--filet)] px-3 py-2" open={Boolean(v.repriseExercice || v.sortieLe || v.valeurResiduelle)}>
        <summary className="cursor-pointer text-sm font-semibold">Bien déjà amorti, valeur résiduelle ou sortie</summary>
        <div className="mt-3 grid gap-4 pb-2 sm:grid-cols-2">
          <Champ libelle="Premier exercice tenu ici" precision="Pour un bien déjà amorti dans une autre comptabilité.">
            <input {...champ("repriseExercice")} inputMode="numeric" maxLength={4} placeholder="2027" className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          <Champ libelle="Amortissements déjà pratiqués, F">
            <input {...champ("cumulAnterieur")} inputMode={clavierMontant()} placeholder="0" className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          <Champ libelle="Valeur résiduelle, F">
            <input {...champ("valeurResiduelle")} inputMode={clavierMontant()} placeholder="0" className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          <Champ libelle="Cédé ou mis au rebut le" precision="Pour une sortie déjà écrite à la main. Sinon, enregistrez le plan puis « Vendre ou sortir ».">
            <input {...champ("sortieLe")} type="date" className={CLASSE_CHAMP} />
          </Champ>
        </div>
      </details>
      <div className="mt-4 rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-sm">
        {refus ? (
          <p className="text-[var(--encre-faible)]">{refus}</p>
        ) : (
          <table className="w-full">
            <thead className="text-left text-xs text-[var(--encre-faible)]">
              <tr>
                <th className="py-1 font-medium">Exercice</th>
                <th className="py-1 text-right font-medium">Dotation</th>
                <th className="py-1 text-right font-medium">Valeur nette</th>
              </tr>
            </thead>
            <tbody className="chiffres">
              {tableauAmortissement(plan).map((l) => (
                <tr key={l.exercice}>
                  <td className="py-0.5">{l.exercice}</td>
                  <td className="py-0.5 text-right">{fmt(l.dotation)}</td>
                  <td className="py-0.5 text-right">{fmt(l.valeurNette)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

/** Passer ou annuler les dotations d'un exercice. */
export function GesteDotations({ exercice, passees, montant }: { exercice: string; passees: boolean; montant: number }) {
  const op = useOperation();
  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <button
        type="button"
        disabled={op.enCours}
        onClick={async () => {
          const question = passees
            ? `Annuler les dotations de ${exercice} ? Leur écriture sera contrepassée.`
            : `Passer les dotations de ${exercice} ? Une écriture de ${fmt(montant)} ${symboleCourt()} sera datée du 31 décembre ${exercice}.`;
          if (await confirmer(question, { action: passees ? "Annuler les dotations" : "Passer les dotations" })) op.lancer(() => (passees ? annulerDotations(exercice) : passerDotations(exercice)));
        }}
        className={
          passees
            ? "h-cible rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50"
            : "h-cible rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50"
        }
      >
        {passees ? `Annuler les dotations ${exercice}` : `Passer les dotations ${exercice}`}
      </button>
      <Retour resultat={op.resultat} />
    </div>
  );
}
