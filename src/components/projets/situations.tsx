"use client";

import { useState } from "react";

import { saisir } from "@/components/ui/dialogues";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { fmt, fmtTaux } from "@/lib/format";
import { nomDevise, symboleCourt, tauxTvaTexte } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie, montantSaisi } from "@/lib/saisie-montant";
import { facturerSituation } from "@/modules/facturation/actions";
import { annulerSituation, enregistrerConditions, etablirSituation } from "@/modules/projets/situations-actions";
import { decompter, type ConditionsSituation, type Cumul } from "@/modules/projets/situations-regles";
import { nomTaxe } from "@/lib/pays";

const pourcent = (bp: number) => fmtTaux(bp / 100);

/** Les conditions du marché : proposées depuis le prix de vente du projet et les valeurs décidées par la direction. */
export function ConditionsMarche({ projetId, proposees, existe }: { projetId: string; proposees: ConditionsSituation; existe: boolean }) {
  return (
    <FormulaireRepliable
      libelle={existe ? "Modifier les conditions" : "Fixer les conditions du marché"}
      titre="Conditions du marché"
      action={(d) => enregistrerConditions(projetId, d)}
      variante={existe ? "discret" : "principal"}
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ libelle="Montant du marché HT" precision={`En ${nomDevise()}. Repris du prix de vente du projet.`}>
            <input name="montantMarcheHt" required inputMode={clavierMontant()} defaultValue={montantEnSaisie(proposees.montantMarcheHt || null)} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          <Champ libelle={`${nomTaxe()} (%)`} precision={`${tauxTvaTexte()} % au taux normal ; 0 pour un marché exonéré.`}>
            <input name="tauxTva" required inputMode="decimal" defaultValue={pourcent(proposees.tauxTvaBp)} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          <Champ libelle="Retenue de garantie (%)" precision="5 % par défaut, sur le montant HT des travaux.">
            <input name="tauxRetenue" required inputMode="decimal" defaultValue={pourcent(proposees.tauxRetenueBp)} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          <Champ libelle="Avance de démarrage HT" precision={`En ${nomDevise()} ; vide ou 0 s'il n'y en a pas.`}>
            <input name="avanceDemarrage" inputMode={clavierMontant()} defaultValue={montantEnSaisie(proposees.avanceDemarrage || null)} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          <Champ libelle="Remboursement de l'avance : début (%)" precision="Part du marché exécutée où le précompte commence.">
            <input name="remboursementDebut" required inputMode="decimal" defaultValue={pourcent(proposees.remboursementDebutBp)} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          <Champ libelle="Remboursement de l'avance : fin (%)" precision="Part du marché exécutée où l'avance est soldée.">
            <input name="remboursementFin" required inputMode="decimal" defaultValue={pourcent(proposees.remboursementFinBp)} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
        </div>
        <p className="text-xs text-[var(--encre-faible)]">Les conditions se figent dès que la première situation est établie.</p>
      </div>
    </FormulaireRepliable>
  );
}

/** Nouvelle situation : on déclare le cumul des travaux à date, le décompte se lit avant d'enregistrer. */
export function NouvelleSituation({
  projetId,
  conditions,
  precedent,
  rang,
  aujourdhui,
}: {
  projetId: string;
  conditions: ConditionsSituation;
  precedent: Cumul;
  rang: number;
  aujourdhui: string;
}) {
  return (
    <FormulaireRepliable libelle={`Établir la situation n° ${rang}`} titre={`Situation de travaux n° ${rang}`} action={(d) => etablirSituation(projetId, d)} presentation="ample">
      <ChampsSituation conditions={conditions} precedent={precedent} aujourdhui={aujourdhui} />
    </FormulaireRepliable>
  );
}

function ChampsSituation({ conditions, precedent, aujourdhui }: { conditions: ConditionsSituation; precedent: Cumul; aujourdhui: string }) {
  const [saisie, setSaisie] = useState("");
  const brut = montantSaisi(saisie);
  let apercu: ReturnType<typeof decompter> | null = null;
  let refus: string | null = null;
  if (brut !== null && !Number.isNaN(brut)) {
    try {
      apercu = decompter(brut, precedent, conditions);
    } catch (e) {
      refus = e instanceof Error ? e.message : null;
    }
  }
  const lignes: [string, keyof Cumul, number][] = [
    ["Travaux HT", "travauxHt", 1],
    ["TVA", "tva", 1],
    ["Retenue de garantie", "retenue", -1],
    ["Remboursement de l'avance", "remboursementAvance", -1],
    ["Net à payer", "netAPayer", 1],
  ];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <Champ libelle="Cumul HT des travaux exécutés à date" precision={`Situation précédente : ${fmt(precedent.travauxHt)} ; marché : ${fmt(conditions.montantMarcheHt)}.`}>
          <input
            name="cumulTravauxHt"
            required
            inputMode={clavierMontant()}
            autoFocus
            value={saisie}
            onChange={(e) => setSaisie(e.target.value)}
            className={`${CLASSE_CHAMP} chiffres`}
          />
        </Champ>
        <Champ libelle="Travaux arrêtés au">
          <input name="arreteeAu" type="date" required defaultValue={aujourdhui} className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <Champ libelle="Observations" precision="Facultatif : ouvrages réalisés, attachements, réserves.">
        <textarea name="observations" rows={2} maxLength={1000} className={`${CLASSE_CHAMP} h-auto py-2`} />
      </Champ>
      {refus && <Retour resultat={{ ok: false, message: refus }} />}
      {apercu && (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-[var(--encre-faible)]">
              <th className="py-1 text-left font-medium" />
              <th className="py-1 text-right font-medium">Cumul</th>
              <th className="py-1 text-right font-medium">Précédent</th>
              <th className="py-1 text-right font-medium">Cette situation</th>
            </tr>
          </thead>
          <tbody className="chiffres">
            {lignes.map(([libelle, cle, signe]) => (
              <tr key={cle} className={cle === "netAPayer" ? "border-t border-[var(--filet)] font-semibold" : ""}>
                <td className="py-1">{libelle}</td>
                <td className="py-1 text-right">{fmt(signe * apercu.cumul[cle])}</td>
                <td className="py-1 text-right">{fmt(signe * apercu.precedent[cle])}</td>
                <td className="py-1 text-right">{fmt(signe * apercu.periode[cle])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** Annuler la dernière situation : le numéro reste, le motif est exigé. */
export function AnnulerSituation({ projetId, situationId, numero }: { projetId: string; situationId: string; numero: string }) {
  const op = useOperation();
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        disabled={op.enCours}
        onClick={async () => {
          const motif = await saisir({
            titre: `Annuler la situation ${numero} ?`,
            detail: "Le numéro reste dans la suite ; la situation suivante repartira du cumul précédent.",
            libelle: "Motif",
            minimum: 3,
            maximum: 300,
            action: "Annuler la situation",
          });
          if (motif) op.lancer(() => annulerSituation(projetId, situationId, motif));
        }}
        className="text-xs font-semibold text-danger-600 hover:underline"
      >
        Annuler
      </button>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </span>
  );
}

/**
 * Facturer une situation : la facture s'émet aussitôt, au HT de la période,
 * retenue de garantie et remboursement de l'avance déduits.
 */
export function FacturerSituation({
  situationId,
  numero,
  netAPayer,
  aujourdhui,
}: {
  situationId: string;
  numero: string;
  netAPayer: number;
  aujourdhui: string;
}) {
  return (
    <FormulaireRepliable
      libelle="Facturer"
      titre={`Facturer la situation ${numero}`}
      variante="discret"
      action={async (d) => {
        const r = await facturerSituation(situationId, String(d.get("datePiece") ?? ""));
        return r.ok ? { ok: true, message: r.message ?? "Facture émise." } : r;
      }}
    >
      <div className="space-y-3">
        <Champ libelle="Date de la facture">
          <input name="datePiece" type="date" required defaultValue={aujourdhui} className={CLASSE_CHAMP} />
        </Champ>
        <p className="text-sm text-[var(--encre-douce)]">
          La facture est émise tout de suite, numérotée, au client du projet : une ligne « Travaux exécutés » au HT de la situation, la TVA
          du marché, puis la retenue de garantie et le remboursement de l&apos;avance en déduction. Net à payer d&apos;après le décompte :{" "}
          <span className="chiffres font-semibold">{fmt(netAPayer)} {symboleCourt()}</span> (la TVA de la facture peut s&apos;en écarter de très peu, par l&apos;arrondi).
        </p>
      </div>
    </FormulaireRepliable>
  );
}
