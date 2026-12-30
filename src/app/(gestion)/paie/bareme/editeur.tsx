"use client";

import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { enregistrerBareme } from "@/modules/paie/actions";
import { BAREME_ITS_2024, calculerBulletinPaie, type BaremePaie } from "@/modules/paie/calcul";
import { reglages, symboleCourt } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie, montantOuZero } from "@/lib/saisie-montant";

const libelle = "mb-1 block text-xs font-semibold text-[var(--encre-faible)]";
/** Saisie en pour cent (6,30), stockage en points de base (630). */
const versBp = (v: string) => Math.round(Number(v.replace(",", ".")) * 100);
const depuisBp = (bp: number) => String(bp / 100).replace(".", ",");
/** Illisible vaut zéro : l'exemple se recalcule à chaque frappe. */
const entier = (v: string) => montantOuZero(v) || 0;

function etatInitial(b: BaremePaie) {
  return {
    taux: {
      sal: depuisBp(b.cnpsRetraiteSalarieBp),
      pat: depuisBp(b.cnpsRetraitePatronalBp),
      pf: depuisBp(b.prestationsFamilialesBp),
      at: depuisBp(b.accidentTravailBp),
      plafond: montantEnSaisie(b.cnpsPlafondMensuel),
      plafondPf: b.plafondPrestationsMensuel !== undefined ? montantEnSaisie(b.plafondPrestationsMensuel) : "",
      cmuSal: montantEnSaisie(b.cmuSalarie ?? 0),
      cmuPat: montantEnSaisie(b.cmuPatronal ?? 0),
      ricf: montantEnSaisie(b.reductionParDemiPart ?? 0),
      ce: depuisBp(b.contributionEmployeurBp ?? 0),
      ta: depuisBp(b.taxeApprentissageBp ?? 0),
      fpc: depuisBp(b.formationContinueBp ?? 0),
    },
    surBrut: Boolean(b.impotSurBrut),
    tranches: b.tranchesImpot.map((t) => ({ seuil: montantEnSaisie(t.seuil), taux: depuisBp(t.tauxBp) })),
  };
}

/**
 * Édition du barème. Un exemple de bulletin se recalcule à chaque frappe :
 * c'est lui qu'on confronte à un bulletin réel avant d'attester.
 */
export function EditeurBareme({ initial }: { initial: BaremePaie }) {
  const op = useOperation();
  const depart = etatInitial(initial);
  const [taux, setTaux] = useState(depart.taux);
  const [surBrut, setSurBrut] = useState(depart.surBrut);
  const [tranches, setTranches] = useState(depart.tranches);
  const [parts, setParts] = useState("1");
  const reprendreIts2024 = () => {
    const r = etatInitial(BAREME_ITS_2024);
    setTaux(r.taux);
    setSurBrut(r.surBrut);
    setTranches(r.tranches);
    setAtteste(false);
  };
  const [atteste, setAtteste] = useState(false);
  const [exemple, setExemple] = useState(() => montantEnSaisie(250_000));

  const bareme: BaremePaie = {
    cnpsRetraiteSalarieBp: versBp(taux.sal),
    cnpsRetraitePatronalBp: versBp(taux.pat),
    prestationsFamilialesBp: versBp(taux.pf),
    accidentTravailBp: versBp(taux.at),
    cnpsPlafondMensuel: entier(taux.plafond),
    tranchesImpot: tranches.map((t) => ({ seuil: entier(t.seuil), tauxBp: versBp(t.taux) })),
    ...(taux.plafondPf.trim() ? { plafondPrestationsMensuel: entier(taux.plafondPf) } : {}),
    cmuSalarie: entier(taux.cmuSal),
    cmuPatronal: entier(taux.cmuPat),
    impotSurBrut: surBrut,
    reductionParDemiPart: entier(taux.ricf),
    contributionEmployeurBp: versBp(taux.ce),
    taxeApprentissageBp: versBp(taux.ta),
    formationContinueBp: versBp(taux.fpc),
  };
  let apercu: ReturnType<typeof calculerBulletinPaie> | null = null;
  try {
    apercu = calculerBulletinPaie(
      { salaireBase: entier(exemple), primesImposables: 0, indemnitesNonImposables: 0, retenuesDiverses: 0, partsFiscales: Math.round(Number(parts.replace(",", ".")) * 10) },
      bareme,
    );
  } catch {
    apercu = null;
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <section className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--surface-creuse)] p-3 text-sm">
          <span>Taux du bulletin de référence {reglages().nomCourt} (ITS 2024, CMU, taxes employeur).</span>
          <button type="button" onClick={reprendreIts2024} className="h-cible rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 font-medium hover:border-marque-400">
            Reprendre le barème ivoirien 2024
          </button>
        </div>
        <h2 className="mb-3 text-base font-semibold">Cotisations CNPS</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["sal", "Retraite, part salariale (%)"],
              ["pat", "Retraite, part patronale (%)"],
              ["pf", "Prestations familiales, patronal (%)"],
              ["at", "Accident du travail, patronal (%)"],
            ] as const
          ).map(([cle, texte]) => (
            <label key={cle} className="block">
              <span className={libelle}>{texte}</span>
              <input inputMode="decimal" value={taux[cle]} onChange={(e) => setTaux({ ...taux, [cle]: e.target.value })} className={`${CLASSE_CHAMP} chiffres`} />
            </label>
          ))}
          <label className="block sm:col-span-2">
            <span className={libelle}>Plafond mensuel de l&apos;assiette retraite ({symboleCourt()})</span>
            <input inputMode={clavierMontant()} value={taux.plafond} onChange={(e) => setTaux({ ...taux, plafond: e.target.value })} className={`${CLASSE_CHAMP} chiffres`} />
          </label>
          <label className="block sm:col-span-2">
            <span className={libelle}>Plafond mensuel des prestations familiales et de l&apos;accident du travail ({symboleCourt()}, vide : pas de plafond)</span>
            <input inputMode={clavierMontant()} value={taux.plafondPf} onChange={(e) => setTaux({ ...taux, plafondPf: e.target.value })} className={`${CLASSE_CHAMP} chiffres`} />
          </label>
          <label className="block">
            <span className={libelle}>CMU, forfait salarié ({symboleCourt()} par mois)</span>
            <input inputMode={clavierMontant()} value={taux.cmuSal} onChange={(e) => setTaux({ ...taux, cmuSal: e.target.value })} className={`${CLASSE_CHAMP} chiffres`} />
          </label>
          <label className="block">
            <span className={libelle}>CMU, forfait employeur ({symboleCourt()} par mois)</span>
            <input inputMode={clavierMontant()} value={taux.cmuPat} onChange={(e) => setTaux({ ...taux, cmuPat: e.target.value })} className={`${CLASSE_CHAMP} chiffres`} />
          </label>
        </div>

        <h2 className="mb-3 mt-6 text-base font-semibold">Taxes de l&apos;employeur (sur le brut imposable)</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {(
            [
              ["ce", "Contribution employeur (%)"],
              ["ta", "Taxe d'apprentissage (%)"],
              ["fpc", "Formation continue, FPC (%)"],
            ] as const
          ).map(([cle, texte]) => (
            <label key={cle} className="block">
              <span className={libelle}>{texte}</span>
              <input inputMode="decimal" value={taux[cle]} onChange={(e) => setTaux({ ...taux, [cle]: e.target.value })} className={`${CLASSE_CHAMP} chiffres`} />
            </label>
          ))}
        </div>

        <h2 className="mb-1 mt-6 text-base font-semibold">Impôt sur salaire</h2>
        <p className="mb-3 text-xs text-[var(--encre-faible)]">Tranches marginales : chaque taux frappe la part du revenu imposable au-dessus de son seuil.</p>
        <label className="mb-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={surBrut} onChange={(e) => setSurBrut(e.target.checked)} className="accent-marque-600" />
          <span>ITS (réforme 2024) : le barème frappe le brut imposable, sans déduire la retraite</span>
        </label>
        <label className="mb-3 block max-w-xs">
          <span className={libelle}>RICF, réduction par demi-part au-delà d&apos;une part ({symboleCourt()})</span>
          <input inputMode={clavierMontant()} value={taux.ricf} onChange={(e) => setTaux({ ...taux, ricf: e.target.value })} className={`${CLASSE_CHAMP} chiffres`} />
        </label>
        <ul className="space-y-2">
          {tranches.map((t, i) => (
            <li key={i} className="flex flex-wrap items-end gap-2">
              <label className="block">
                <span className={libelle}>Au-delà de ({symboleCourt()})</span>
                <input inputMode={clavierMontant()} value={t.seuil} onChange={(e) => setTranches(tranches.map((x, j) => (j === i ? { ...x, seuil: e.target.value } : x)))} className={`${CLASSE_CHAMP} chiffres w-40`} />
              </label>
              <label className="block">
                <span className={libelle}>Taux (%)</span>
                <input inputMode="decimal" value={t.taux} onChange={(e) => setTranches(tranches.map((x, j) => (j === i ? { ...x, taux: e.target.value } : x)))} className={`${CLASSE_CHAMP} chiffres w-24`} />
              </label>
              <button type="button" onClick={() => setTranches(tranches.filter((_, j) => j !== i))} className="h-cible px-2 text-sm text-danger-600 hover:underline">
                Retirer
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setTranches([...tranches, { seuil: "", taux: "" }])} className="mt-2 rounded-lg border border-dashed border-[var(--filet)] px-3 py-2 text-sm hover:border-marque-400">
          + Ajouter une tranche
        </button>

        <label className="mt-6 flex items-start gap-2.5 rounded-lg border border-alerte-500 bg-alerte-50 p-3 text-sm text-alerte-600">
          <input type="checkbox" checked={atteste} onChange={(e) => setAtteste(e.target.checked)} className="mt-0.5 accent-marque-600" />
          <span>
            J&apos;atteste avoir vérifié ces taux auprès de la CNPS et de la DGI (ou de notre comptable), et les avoir confrontés à un bulletin réel.
            Sans cette attestation, le barème est enregistré mais aucune paie ne peut être validée.
          </span>
        </label>
        {op.resultat && <Retour resultat={op.resultat} />}
        <div className="mt-4 flex justify-end">
          <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => enregistrerBareme(bareme, atteste))} className="h-cible rounded-lg bg-marque-500 px-4 text-sm font-semibold text-white disabled:opacity-50">
            {op.enCours ? "Enregistrement…" : atteste ? "Enregistrer et attester" : "Enregistrer sans attester"}
          </button>
        </div>
      </section>

      <aside className="h-fit rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 lg:sticky lg:top-6">
        <h2 className="text-base font-semibold">Bulletin d&apos;exemple</h2>
        <label className="mt-3 block">
          <span className={libelle}>Salaire brut mensuel ({symboleCourt()})</span>
          <input inputMode={clavierMontant()} value={exemple} onChange={(e) => setExemple(e.target.value)} className={`${CLASSE_CHAMP} chiffres`} />
        </label>
        <label className="mt-2 block">
          <span className={libelle}>Parts fiscales</span>
          <input inputMode="decimal" value={parts} onChange={(e) => setParts(e.target.value)} className={`${CLASSE_CHAMP} chiffres`} />
        </label>
        {apercu ? (
          <dl className="chiffres mt-3 space-y-1 text-sm">
            <div className="flex justify-between"><dt>Brut</dt><dd>{fmt(apercu.brut)}</dd></div>
            <div className="flex justify-between"><dt>CNPS salariale</dt><dd>− {fmt(apercu.cnpsSalarie)}</dd></div>
            <div className="flex justify-between"><dt>Base imposable</dt><dd>{fmt(apercu.baseImposable)}</dd></div>
            <div className="flex justify-between"><dt>CMU</dt><dd>− {fmt(apercu.cmuSalarie)}</dd></div>
            <div className="flex justify-between"><dt>Impôt (après RICF {fmt(apercu.ricf)})</dt><dd>− {fmt(apercu.impot)}</dd></div>
            <div className="flex justify-between border-t border-[var(--filet)] pt-1 font-bold"><dt>Net à payer</dt><dd>{fmt(apercu.net)}</dd></div>
            <div className="flex justify-between pt-2 text-[var(--encre-faible)]"><dt>Charges patronales</dt><dd>{fmt(apercu.chargesPatronales)}</dd></div>
            <div className="flex justify-between text-[var(--encre-faible)]"><dt>Taxes employeur</dt><dd>{fmt(apercu.taxesEmployeur)}</dd></div>
            <div className="flex justify-between text-[var(--encre-faible)]"><dt>Coût employeur</dt><dd>{fmt(apercu.coutTotal)}</dd></div>
          </dl>
        ) : (
          <p className="mt-3 text-sm text-danger-600">Barème incomplet.</p>
        )}
        <p className="mt-3 text-xs text-[var(--encre-faible)]">Comparez ce résultat à un bulletin établi par votre comptable ou par l&apos;ancien logiciel avant d&apos;attester.</p>
      </aside>
    </div>
  );
}
