"use client";

import { CLASSE_CHAMP_COMPACT } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie, montantSaisi } from "@/lib/saisie-montant";
import { LIGNES_MAX, NATURES_LIGNE, lireParts, type LigneVariable, type NatureLigne } from "@/modules/paie/calcul";

/** Une ligne en cours de saisie : le montant reste du texte jusqu'à l'envoi. */
export interface LigneSaisie {
  libelle: string;
  montant: string;
  nature: NatureLigne;
}

export const versSaisie = (lignes: readonly LigneVariable[]): LigneSaisie[] => lignes.map((l) => ({ libelle: l.libelle, montant: montantEnSaisie(l.montant), nature: l.nature }));
export const partsEnTexte = (dixiemes: number) => String(dixiemes / 10).replace(".", ",");

const montantLu = (v: string) => montantSaisi(v) ?? Number.NaN;

/**
 * Lit la saisie : les lignes vides sont ignorées, une ligne à moitié remplie
 * est refusée. Rend le motif du refus, ou les lignes et les parts.
 */
export function lireSaisie(lignes: readonly LigneSaisie[], parts: string): { erreur: string } | { lignes: LigneVariable[]; partsFiscales: number } {
  const partsFiscales = lireParts(parts);
  if (Number.isNaN(partsFiscales)) return { erreur: "Parts fiscales de 1 à 5, par demi-part : 1, 1,5, 2…" };
  const remplies = lignes.filter((l) => l.libelle.trim() || l.montant.trim());
  const lues: LigneVariable[] = [];
  for (const l of remplies) {
    const montant = montantLu(l.montant);
    if (l.libelle.trim().length < 2) return { erreur: "Chaque ligne porte un libellé." };
    if (Number.isNaN(montant) || montant <= 0) return { erreur: `« ${l.libelle.trim()} » : montant en chiffres.` };
    lues.push({ libelle: l.libelle.trim(), montant, nature: l.nature });
  }
  return { lignes: lues, partsFiscales };
}

const SUGGESTIONS: Record<NatureLigne, string[]> = {
  imposable: ["Prime de rendement", "Heures supplémentaires", "Prime d'ancienneté", "Indemnité de logement", "Gratification"],
  non_imposable: ["Prime de transport", "Prime de panier", "Indemnité de salissure"],
  retenue: ["Avance sur salaire", "Remboursement de prêt", "Cantine"],
};

/**
 * Lignes libres d'un bulletin et parts fiscales. Chaque ligne dit sa nature :
 * gain imposable (cotisé et imposé), gain non imposable, ou retenue sur le net.
 */
export function EditeurLignes({
  lignes,
  changer,
  parts,
  changerParts,
}: {
  lignes: LigneSaisie[];
  changer: (l: LigneSaisie[]) => void;
  parts: string;
  changerParts: (p: string) => void;
}) {
  const maj = (i: number, l: Partial<LigneSaisie>) => changer(lignes.map((x, j) => (j === i ? { ...x, ...l } : x)));
  const total = (n: NatureLigne) => lignes.filter((l) => l.nature === n).reduce((t, l) => t + (montantLu(l.montant) || 0), 0);

  return (
    <div className="space-y-2 text-xs">
      <datalist id="libelles-lignes-paie">
        {Object.values(SUGGESTIONS)
          .flat()
          .map((s) => (
            <option key={s} value={s} />
          ))}
      </datalist>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <p className="font-semibold text-[var(--encre-faible)]">Primes, indemnités et retenues du bulletin</p>
        <label className="flex items-center gap-2">
          <span className="font-semibold text-[var(--encre-faible)]">Parts fiscales</span>
          <input aria-label="Parts fiscales" inputMode="decimal" value={parts} onChange={(e) => changerParts(e.target.value)} className={`${CLASSE_CHAMP_COMPACT} chiffres h-8 w-16 text-right`} />
        </label>
      </div>
      {lignes.length === 0 && <p className="text-[var(--encre-faible)]">Aucune ligne : le bulletin ne porte que le salaire de base.</p>}
      <ul className="space-y-1.5">
        {lignes.map((l, i) => (
          <li key={i} className="flex flex-wrap items-center gap-2">
            <select aria-label="Nature de la ligne" value={l.nature} onChange={(e) => maj(i, { nature: e.target.value as NatureLigne })} className={`${CLASSE_CHAMP_COMPACT} h-8 w-44`}>
              {Object.entries(NATURES_LIGNE).map(([cle, libelle]) => (
                <option key={cle} value={cle}>
                  {libelle}
                </option>
              ))}
            </select>
            <input
              aria-label="Libellé de la ligne"
              list="libelles-lignes-paie"
              placeholder="Prime de rendement"
              maxLength={80}
              value={l.libelle}
              onChange={(e) => maj(i, { libelle: e.target.value })}
              className={`${CLASSE_CHAMP_COMPACT} h-8 min-w-48 flex-1`}
            />
            <input aria-label="Montant de la ligne" inputMode={clavierMontant()} placeholder={symboleCourt()} value={l.montant} onChange={(e) => maj(i, { montant: e.target.value })} className={`${CLASSE_CHAMP_COMPACT} chiffres h-8 w-28 text-right`} />
            <button type="button" onClick={() => changer(lignes.filter((_, j) => j !== i))} className="h-8 px-1.5 text-danger-600 hover:underline">
              Retirer
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          disabled={lignes.length >= LIGNES_MAX}
          onClick={() => changer([...lignes, { libelle: "", montant: "", nature: "imposable" }])}
          className="h-8 rounded-lg border border-dashed border-[var(--filet)] px-3 font-semibold hover:border-marque-400 disabled:opacity-50"
        >
          + Ajouter une ligne
        </button>
        <span className="chiffres text-[var(--encre-faible)]">
          Imposable {fmt(total("imposable"))} · Non imposable {fmt(total("non_imposable"))} · Retenues {fmt(total("retenue"))}
        </span>
      </div>
    </div>
  );
}
