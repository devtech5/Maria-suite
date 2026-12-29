"use client";

import { useState } from "react";

import { Geste } from "@/components/crm/gestes";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { cocherEtapePlan, declarerPret, enregistrerControle, enregistrerHebdo, leverReserve, marquerHebdoVu, modifierPlan, ouvrirPlan, transmettreHebdo } from "@/modules/technicien/actions";
import {
  AVIS,
  LIBELLE_AVIS,
  LIBELLE_ETAT_MATERIEL,
  LIBELLE_FAMILLE,
  LIBELLE_NATURE,
  LIBELLE_RESULTAT,
  MATERIEL,
  NATURES_CONTROLE,
  POINTS_CONTROLE,
  type EtatMateriel,
  type NatureControle,
  type ResultatPoint,
} from "@/modules/technicien/regles";

const ZONE = `${CLASSE_CHAMP} h-auto! py-2`;

// -------------------------------------------------------------- préparation

export function OuvrirPlan({ projetId, aujourdhui }: { projetId: string; aujourdhui: string }) {
  return (
    <FormulaireRepliable libelle="Ouvrir le plan de travail" titre="Ouvrir le plan de travail" action={(d) => ouvrirPlan(projetId, d)} valider="Ouvrir">
      <Champ libelle="Premier jour des études" precision="Quinze jours d'études, puis sept jours de planification.">
        <input name="debut" type="date" required defaultValue={aujourdhui} className={CLASSE_CHAMP} />
      </Champ>
    </FormulaireRepliable>
  );
}

export interface ValeursPlan {
  debut: string;
  objectifs: string | null;
  contraintes: string | null;
  avis: string | null;
  materiel: Partial<Record<string, EtatMateriel>>;
}

export function ModifierPlan({ projetId, valeurs }: { projetId: string; valeurs: ValeursPlan }) {
  return (
    <FormulaireRepliable libelle="Remplir la préparation" titre="Préparation du chantier" action={(d) => modifierPlan(projetId, d)} presentation="ample">
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Premier jour des études">
          <input name="debut" type="date" required defaultValue={valeurs.debut} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Avis de faisabilité">
          <select name="avis" defaultValue={valeurs.avis ?? ""} className={CLASSE_CHAMP}>
            <option value="">À donner</option>
            {AVIS.map((a) => (
              <option key={a} value={a}>
                {LIBELLE_AVIS[a]}
              </option>
            ))}
          </select>
        </Champ>
        <div className="sm:col-span-2">
          <Champ libelle="Objectifs du chantier">
            <textarea name="objectifs" rows={3} maxLength={4000} defaultValue={valeurs.objectifs ?? ""} placeholder="Ce qui doit être livré, avec quelle qualité et dans quel délai." className={ZONE} />
          </Champ>
        </div>
        <div className="sm:col-span-2">
          <Champ libelle="Contraintes et risques">
            <textarea name="contraintes" rows={3} maxLength={4000} defaultValue={valeurs.contraintes ?? ""} placeholder="Accès, sol, voisinage, réseaux, saison des pluies." className={ZONE} />
          </Champ>
        </div>
        {(["protection", "controle"] as const).map((famille) => (
          <fieldset key={famille}>
            <legend className="mb-2 text-sm font-medium">{LIBELLE_FAMILLE[famille]}</legend>
            <div className="space-y-2">
              {MATERIEL.filter((m) => m.famille === famille).map((m) => (
                <label key={m.cle} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0">{m.libelle}</span>
                  <select name={`materiel_${m.cle}`} defaultValue={valeurs.materiel[m.cle] ?? "manquant"} className="h-10 w-32 shrink-0 rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-2 text-sm">
                    {(Object.keys(LIBELLE_ETAT_MATERIEL) as EtatMateriel[]).map((e) => (
                      <option key={e} value={e}>
                        {LIBELLE_ETAT_MATERIEL[e]}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
    </FormulaireRepliable>
  );
}

export function EtapePlan({ projetId, cle, libelle, fait, precision, modifiable }: { projetId: string; cle: string; libelle: string; fait: boolean; precision: string | null; modifiable: boolean }) {
  const op = useOperation();
  return (
    <li>
      <label className={`flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm ${modifiable ? "cursor-pointer hover:bg-[var(--surface-creuse)]" : ""}`}>
        <input type="checkbox" checked={fait} disabled={!modifiable || op.enCours} onChange={(e) => op.lancer(() => cocherEtapePlan(projetId, cle, e.target.checked))} className="mt-0.5 size-4 shrink-0 accent-marque-600" />
        <span>
          <span className={fait ? "text-[var(--encre-douce)]" : ""}>{libelle}</span>
          {precision && <span className="block text-xs text-[var(--encre-faible)]">{precision}</span>}
        </span>
      </label>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </li>
  );
}

export function DeclarerPret({ projetId, pret }: { projetId: string; pret: boolean }) {
  const op = useOperation();
  return (
    <div>
      <button
        type="button"
        disabled={op.enCours}
        onClick={() => op.lancer(() => declarerPret(projetId, !pret))}
        className={`h-cible rounded-lg px-4 text-sm font-semibold disabled:opacity-50 ${pret ? "border border-[var(--filet)] hover:bg-[var(--surface-creuse)]" : "bg-marque-600 text-white hover:bg-marque-700"}`}
      >
        {pret ? "Rouvrir la préparation" : "Déclarer prêt à démarrer"}
      </button>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </div>
  );
}

// ------------------------------------------------------------- rapport hebdo

export function SaisieHebdo({ projetId, lundi, transmis, valeurs }: { projetId: string; lundi: string; transmis: boolean; valeurs: { bilan: string | null; difficultes: string | null; besoins: string | null; semaineProchaine: string | null } }) {
  const op = useOperation();
  const champs = [
    ["bilan", "Bilan de la semaine", "Ce qui a avancé, la conformité aux plans, la qualité."],
    ["difficultes", "Difficultés", "Retards, malfaçons, manque de main-d'œuvre."],
    ["besoins", "Besoins et approvisionnements", "Matériaux à commander, matériel à prévoir."],
    ["semaineProchaine", "Semaine prochaine", "Travaux prévus et contrôles à faire."],
  ] as const;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        const brouillon = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "brouillon";
        op.lancer(() => (brouillon ? enregistrerHebdo(projetId, lundi, d) : transmettreHebdo(projetId, lundi, d)));
      }}
      className="space-y-4 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm"
    >
      <div className="grid gap-4 lg:grid-cols-2">
        {champs.map(([nom, libelle, aide]) => (
          <Champ key={nom} libelle={libelle}>
            <textarea name={nom} rows={4} maxLength={4000} defaultValue={valeurs[nom] ?? ""} placeholder={aide} className={ZONE} />
          </Champ>
        ))}
      </div>
      <Retour resultat={op.resultat} />
      <div className="actions-ligne flex flex-wrap justify-end gap-2">
        {!transmis && (
          <button type="submit" value="brouillon" disabled={op.enCours} className="h-cible rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50">
            Enregistrer le brouillon
          </button>
        )}
        <button type="submit" value="transmettre" disabled={op.enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
          {transmis ? "Corriger et transmettre de nouveau" : "Transmettre le rapport"}
        </button>
      </div>
    </form>
  );
}

export function ViserHebdo({ projetId, lundi }: { projetId: string; lundi: string }) {
  return (
    <FormulaireRepliable libelle="Marquer vu" titre="Marquer le rapport vu" action={(d) => marquerHebdoVu(projetId, lundi, d)} valider="Marquer vu">
      <Champ libelle="Votre mot au technicien" precision="Facultatif. Le rapport ne se modifie plus ensuite.">
        <textarea name="commentaire" rows={4} maxLength={2000} className={ZONE} />
      </Champ>
    </FormulaireRepliable>
  );
}

// ----------------------------------------------------------------- contrôles

const RESULTATS = Object.keys(LIBELLE_RESULTAT) as ResultatPoint[];

export function NouveauControle({ projetId, aujourdhui }: { projetId: string; aujourdhui: string }) {
  const [nature, setNature] = useState<NatureControle>("qualite");
  const [reponses, setReponses] = useState<Record<string, ResultatPoint>>({});
  const points = POINTS_CONTROLE[nature];
  const defauts = points.filter((_, i) => reponses[`${nature}${i}`] === "non_conforme").length;
  return (
    <FormulaireRepliable libelle="Nouveau contrôle" titre="Nouveau contrôle" action={(d) => enregistrerControle(projetId, d)} presentation="ample" valider="Enregistrer le contrôle">
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Nature">
          <select name="nature" value={nature} onChange={(e) => setNature(e.target.value as NatureControle)} className={CLASSE_CHAMP}>
            {NATURES_CONTROLE.map((n) => (
              <option key={n} value={n}>
                {LIBELLE_NATURE[n]}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Date">
          <input name="jour" type="date" required max={aujourdhui} defaultValue={aujourdhui} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Ouvrage ou zone">
          <input name="ouvrage" required maxLength={200} placeholder="Dalle du R+1, façade nord…" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Personnes présentes" precision="Facultatif.">
          <input name="presents" maxLength={500} placeholder="Client, architecte, sous-traitant" className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <ul className="mt-4 divide-y divide-[var(--filet)] rounded-xl border border-[var(--filet)]">
        {points.map((p, i) => {
          const cle = `${nature}${i}`;
          return (
            <li key={cle} className="px-3 py-2.5">
              <fieldset className="flex flex-wrap items-center justify-between gap-2">
                <legend className="float-left mr-3 min-w-0 flex-1 basis-56 text-sm">{p}</legend>
                <span className="flex flex-wrap gap-1">
                  {RESULTATS.map((r) => (
                    <label
                      key={r}
                      className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-semibold has-focus-visible:ring-2 has-focus-visible:ring-marque-500 ${
                        reponses[cle] === r ? (r === "non_conforme" ? "border-danger-600 bg-danger-600 text-white" : r === "conforme" ? "border-valide-600 bg-valide-600 text-white" : "border-marque-600 bg-marque-600 text-white") : "border-[var(--filet)]"
                      }`}
                    >
                      <input type="radio" name={`resultat_${i}`} value={r} required checked={reponses[cle] === r} onChange={() => setReponses((x) => ({ ...x, [cle]: r }))} className="sr-only" />
                      {LIBELLE_RESULTAT[r]}
                    </label>
                  ))}
                </span>
              </fieldset>
              {reponses[cle] === "non_conforme" && <input name={`observation_${i}`} required maxLength={500} aria-label={`Défaut constaté : ${p}`} placeholder="Défaut constaté, à corriger" className={`${CLASSE_CHAMP} mt-2`} />}
            </li>
          );
        })}
      </ul>
      {defauts > 0 && (
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Champ libelle="Réserves à lever avant le">
            <input name="echeance" type="date" required className={CLASSE_CHAMP} />
          </Champ>
          <Champ libelle="Qui corrige" precision="Facultatif.">
            <input name="chargeDe" maxLength={160} placeholder="Équipe maçonnerie, sous-traitant…" className={CLASSE_CHAMP} />
          </Champ>
        </div>
      )}
      <div className="mt-4">
        <Champ libelle="Observations" precision="Facultatif.">
          <textarea name="observations" rows={3} maxLength={4000} className={ZONE} />
        </Champ>
      </div>
    </FormulaireRepliable>
  );
}

export function LeverReserve({ projetId, id, point }: { projetId: string; id: string; point: string }) {
  return (
    <Geste libelle="Lever" titre={`Lever la réserve : ${point}`} bouton="Lever la réserve" action={(d) => leverReserve(projetId, id, d)}>
      <Champ libelle="Ce qui a été corrigé et vérifié">
        <textarea name="note" required rows={3} maxLength={1000} className={ZONE} />
      </Champ>
    </Geste>
  );
}
