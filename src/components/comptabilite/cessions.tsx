"use client";

import { useState } from "react";

import { saisir } from "@/components/ui/dialogues";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP, Pastille } from "@/components/ui/primitives";
import { fmt, fmtDateIso } from "@/lib/format";
import { nomTaxe } from "@/lib/pays";
import { reglages, symboleCourt, tauxTvaTexte } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie, montantSaisi } from "@/lib/saisie-montant";
import { annulerSortie, encaisserVente, sortirBien } from "@/modules/comptabilite/amortissements-actions";
import { cumulAuJour, type PlanAmortissement } from "@/modules/comptabilite/amortissements-regles";
import { ETATS_BIEN, MOTIFS_SORTIE, prixConseille, resultatSortie, taxeVente, type EtatBien, type MotifSortie } from "@/modules/comptabilite/cessions-regles";

export interface CompteChoix {
  id: string;
  nom: string;
}

const options = (o: Record<string, string>) =>
  Object.entries(o).map(([cle, libelle]) => (
    <option key={cle} value={cle}>
      {libelle}
    </option>
  ));

/** Vendre un bien ou le sortir du parc, avec sa valeur restante et le prix conseillé au fil de la saisie. */
export function FormulaireSortie({ bien, comptes, jour }: { bien: { planId: string; nom: string; plan: PlanAmortissement }; comptes: CompteChoix[]; jour: string }) {
  return (
    <FormulaireRepliable libelle="Vendre ou sortir" titre={`Sortie : ${bien.nom}`} presentation="ample" variante="discret" action={(donnees) => sortirBien(bien.planId, donnees)}>
      <ChampsSortie plan={bien.plan} comptes={comptes} jour={jour} />
    </FormulaireRepliable>
  );
}

function ChampsSortie({ plan, comptes, jour }: { plan: PlanAmortissement; comptes: CompteChoix[]; jour: string }) {
  const [motif, setMotif] = useState<MotifSortie>("vente");
  const [etat, setEtat] = useState<EtatBien>("bon");
  const [sortieLe, setSortieLe] = useState(jour);
  const [prix, setPrix] = useState("");
  const [avecTaxe, setAvecTaxe] = useState("");
  const dateBonne = /^\d{4}-\d{2}-\d{2}$/.test(sortieLe) && sortieLe >= plan.miseEnService && sortieLe <= jour;
  const cumul = dateBonne ? cumulAuJour(plan, sortieLe) : 0;
  const conseil = dateBonne ? prixConseille(plan, sortieLe, etat) : 0;
  const vente = motif === "vente";
  const prixHt = vente ? (montantSaisi(prix) ?? 0) : 0;
  const resultat = resultatSortie({ valeur: plan.valeur, cumul, prixHt });
  const taxe = avecTaxe === "oui" ? taxeVente(prixHt) : 0;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Motif">
          <select name="motif" value={motif} onChange={(e) => setMotif(e.target.value as MotifSortie)} className={CLASSE_CHAMP}>
            {options(MOTIFS_SORTIE)}
          </select>
        </Champ>
        <Champ libelle="Sorti le">
          <input name="sortieLe" type="date" required min={plan.miseEnService} max={jour} value={sortieLe} onChange={(e) => setSortieLe(e.target.value)} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="État du bien">
          <select name="etat" value={etat} onChange={(e) => setEtat(e.target.value as EtatBien)} className={CLASSE_CHAMP}>
            {options(ETATS_BIEN)}
          </select>
        </Champ>
        {vente && (
          <Champ libelle="Acheteur">
            <input name="acquereur" required maxLength={160} className={CLASSE_CHAMP} />
          </Champ>
        )}
      </div>

      <dl className="chiffres my-4 grid grid-cols-2 gap-3 rounded-lg bg-[var(--surface-creuse)] px-3 py-3 text-sm sm:grid-cols-4">
        {[
          { l: "Prix d'achat", m: plan.valeur },
          { l: "Usure", m: cumul },
          { l: "Valeur restante", m: plan.valeur - cumul },
          { l: "Prix conseillé", m: conseil },
        ].map((x) => (
          <div key={x.l}>
            <dt className="text-xs text-[var(--encre-faible)]">{x.l}</dt>
            <dd className="font-semibold">{dateBonne ? fmt(x.m) : "—"}</dd>
          </div>
        ))}
      </dl>

      {vente && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ libelle="Prix de vente hors taxe" precision="Le prix conseillé est une aide, pas une règle fiscale.">
            <input name="prixHt" value={prix} onChange={(e) => setPrix(e.target.value)} inputMode={clavierMontant()} required className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          <Champ libelle={`${nomTaxe()} sur cette vente`} precision="À confirmer avec le comptable pour un bien d'occasion.">
            <select name="avecTaxe" required value={avecTaxe} onChange={(e) => setAvecTaxe(e.target.value)} className={CLASSE_CHAMP}>
              <option value="">Choisir…</option>
              <option value="non">Sans {nomTaxe()}</option>
              <option value="oui">
                Avec {nomTaxe()}, {tauxTvaTexte()} %
              </option>
            </select>
          </Champ>
          <div className="sm:col-span-2">
            <button type="button" disabled={!dateBonne || conseil === 0} onClick={() => setPrix(montantEnSaisie(conseil))} className="rounded-lg border border-[var(--filet)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50">
              Reprendre le prix conseillé
            </button>
          </div>
          <Champ libelle="Encaissé sur" precision="Laissez vide si l'acheteur n'a pas encore payé.">
            <select name="compteTresorerieId" defaultValue="" className={CLASSE_CHAMP}>
              <option value="">Pas encore encaissé</option>
              {options(Object.fromEntries(comptes.map((c) => [c.id, c.nom])))}
            </select>
          </Champ>
        </div>
      )}
      <div className="mt-4">
        <Champ libelle={vente ? "Précision (facultatif)" : "Que s'est-il passé ?"}>
          <input name="precision" required={!vente} maxLength={500} className={CLASSE_CHAMP} />
        </Champ>
      </div>

      {dateBonne && (!vente || prixHt > 0) && (
        <p role="status" className={`mt-4 rounded-lg px-3 py-2 text-sm font-medium ${resultat < 0 ? "bg-alerte-50 text-alerte-600" : "bg-valide-50 text-valide-600"}`}>
          {resultat === 0 ? "Ni gain ni perte." : `${resultat > 0 ? "Gain" : "Perte"} de ${fmt(Math.abs(resultat))} ${symboleCourt()} sur la valeur restante.`}
          {taxe > 0 && ` L'acheteur paie ${fmt(prixHt + taxe)} ${symboleCourt()} taxe comprise.`}
        </p>
      )}
      {vente && prixHt > 0 && resultat > 0 && reglages().pays === "CI" && (
        <p className="mt-2 text-xs text-[var(--encre-faible)]">
          Ce gain entre dans le bénéfice imposable. L&apos;article 28 du Code général des impôts permet de l&apos;en écarter si l&apos;entreprise s&apos;engage à réinvestir le prix de revient du bien et le gain dans les trois ans qui suivent la clôture de l&apos;exercice. À voir avec le comptable.
        </p>
      )}
    </>
  );
}

export interface SortieVue {
  id: string;
  numero: string;
  motif: string;
  sortieLe: string;
  acquereur: string | null;
  precision: string | null;
  valeur: number;
  cumul: number;
  prixConseille: number;
  prixHt: number;
  taxe: number;
  encaisseeLe: string | null;
  annulee: boolean;
  motifAnnulation: string | null;
  code: string;
  designation: string;
}

export function ListeSorties({ sorties, comptes, jour, gerer }: { sorties: SortieVue[]; comptes: CompteChoix[]; jour: string; gerer: boolean }) {
  return (
    <ul className="divide-y divide-[var(--filet)] overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
      {sorties.map((s) => (
        <LigneSortie key={s.id} s={s} comptes={comptes} jour={jour} gerer={gerer} />
      ))}
    </ul>
  );
}

function LigneSortie({ s, comptes, jour, gerer }: { s: SortieVue; comptes: CompteChoix[]; jour: string; gerer: boolean }) {
  const op = useOperation();
  const resultat = resultatSortie(s);
  const vente = s.motif === "vente";
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3">
      <div className="min-w-0 flex-1 basis-60">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          <span className="chiffres">{s.numero}</span> {s.code} {s.designation}
          {s.annulee ? <Pastille>Annulée</Pastille> : vente ? <Pastille ton={s.encaisseeLe ? "valide" : "alerte"}>{s.encaisseeLe ? "Encaissée" : "À encaisser"}</Pastille> : null}
        </p>
        <p className="mt-0.5 text-xs text-[var(--encre-faible)]">
          {MOTIFS_SORTIE[s.motif as MotifSortie]} · {fmtDateIso(s.sortieLe)}
          {s.acquereur && ` · ${s.acquereur}`}
          {s.precision && ` · ${s.precision}`}
        </p>
        {s.annulee && <p className="mt-0.5 text-xs text-[var(--encre-faible)]">Motif : {s.motifAnnulation}</p>}
      </div>
      <dl className={`chiffres grid w-full grid-cols-3 gap-4 text-right text-sm sm:w-auto sm:min-w-96 ${s.annulee ? "line-through opacity-60" : ""}`}>
        <div>
          <dt className="text-xs text-[var(--encre-faible)]">Valeur restante</dt>
          <dd className="font-semibold">{fmt(s.valeur - s.cumul)}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--encre-faible)]">Vendu, hors taxe</dt>
          <dd className="font-semibold">{vente ? fmt(s.prixHt) : "—"}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--encre-faible)]">{resultat < 0 ? "Perte" : "Gain"}</dt>
          <dd className={`font-semibold ${resultat < 0 ? "text-danger-600" : "text-valide-600"}`}>{fmt(Math.abs(resultat))}</dd>
        </div>
      </dl>
      {gerer && !s.annulee && (
        <div className="actions-ligne flex flex-wrap gap-2">
          {vente && !s.encaisseeLe && (
            <FormulaireRepliable libelle="Encaisser" titre={`Encaisser ${s.numero} : ${fmt(s.prixHt + s.taxe)} ${symboleCourt()}`} variante="discret" action={(donnees) => encaisserVente(s.id, donnees)}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Champ libelle="Encaissé sur">
                  <select name="compteTresorerieId" required defaultValue="" className={CLASSE_CHAMP}>
                    <option value="">Choisir…</option>
                    {options(Object.fromEntries(comptes.map((c) => [c.id, c.nom])))}
                  </select>
                </Champ>
                <Champ libelle="Encaissé le">
                  <input name="date" type="date" required min={s.sortieLe} max={jour} defaultValue={jour} className={CLASSE_CHAMP} />
                </Champ>
              </div>
            </FormulaireRepliable>
          )}
          <button
            type="button"
            disabled={op.enCours}
            onClick={async () => {
              const motif = await saisir({ titre: `Annuler ${s.numero} ?`, detail: "Ses écritures seront contrepassées et le bien reviendra au parc.", libelle: "Motif", minimum: 3, maximum: 300, action: "Annuler la sortie" });
              if (motif) op.lancer(() => annulerSortie(s.id, motif));
            }}
            className="rounded-lg border border-[var(--filet)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50"
          >
            Annuler
          </button>
        </div>
      )}
      <Retour resultat={op.resultat} />
    </li>
  );
}
