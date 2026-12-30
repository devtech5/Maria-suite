"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Retour, type Resultat } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { netConvenuPossible } from "@/lib/pays";
import { symboleCourt, symboleDevise } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie, montantOuZero } from "@/lib/saisie-montant";
import { modifierRemuneration } from "@/modules/paie/actions";
import { calculerBulletinPaie, libelleParts, salaireBaseDe, type BaremePaie, type CalculBulletin, type ModeSalaire } from "@/modules/paie/calcul";

/** Ce que l'écran doit savoir de la paie pour calculer pendant la saisie. */
export interface PaieDuPays {
  bareme: BaremePaie;
  /** Un responsable a attesté le barème. */
  verifie: boolean;
}

/** Bulletin d'un mois complet, sans prime ni retenue, depuis le montant convenu. */
function simuler(mode: ModeSalaire, montant: number, bareme: BaremePaie, partsFiscales: number): { calcul: CalculBulletin } | { erreur: string } | null {
  if (Number.isNaN(montant)) return { erreur: "Montant illisible : des chiffres seulement." };
  if (montant === 0) return null;
  try {
    const salaireBase = salaireBaseDe({ salaireBase: montant, netConvenu: mode === "net" ? montant : null }, bareme, partsFiscales);
    return { calcul: calculerBulletinPaie({ salaireBase, primesImposables: 0, indemnitesNonImposables: 0, retenuesDiverses: 0, partsFiscales }, bareme) };
  } catch (erreur) {
    return { erreur: erreur instanceof Error ? erreur.message : "Calcul impossible." };
  }
}

/**
 * Salaire convenu : un montant, et le sens dans lequel il a été négocié.
 * L'autre montant, les retenues et le coût pour l'entreprise se calculent
 * pendant la saisie, avec le même calcul que le bulletin.
 *
 * Porte les champs `modeSalaire` et `salaireBase` du formulaire qui l'entoure.
 */
export function SalaireConvenu({
  bareme,
  verifie,
  partsFiscales,
  modeInitial = "brut",
  montantInitial = "",
  precision,
}: PaieDuPays & { partsFiscales: number; modeInitial?: ModeSalaire; montantInitial?: string; precision?: string }) {
  const [mode, setMode] = useState<ModeSalaire>(modeInitial);
  const [saisie, setSaisie] = useState(montantInitial);
  const auNet = netConvenuPossible();
  const resultat = auNet ? simuler(mode, montantOuZero(saisie), bareme, partsFiscales) : null;
  const calcul = resultat && "calcul" in resultat ? resultat.calcul : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div className="space-y-3">
        {auNet && (
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Salaire convenu en</legend>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-creuse)] p-1">
              {(["brut", "net"] as const).map((m) => (
                <label
                  key={m}
                  className={`grid h-cible cursor-pointer place-items-center rounded-md text-sm font-semibold focus-within:outline-2 focus-within:outline-marque-500 ${
                    mode === m ? "bg-marque-600 text-white" : "text-[var(--encre-douce)] hover:text-[var(--encre)]"
                  }`}
                >
                  <input type="radio" name="modeSalaire" value={m} checked={mode === m} onChange={() => setMode(m)} className="sr-only" />
                  {m === "brut" ? "Brut" : "Net"}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Champ
          libelle={mode === "net" ? `Net mensuel convenu (${symboleDevise()})` : `Salaire de base mensuel brut (${symboleDevise()})`}
          precision={mode === "net" ? "Garanti pour un mois complet, hors primes : le brut s'ajuste si les parts ou le barème changent." : precision}
        >
          <input name="salaireBase" inputMode={clavierMontant()} placeholder="0" value={saisie} onChange={(e) => setSaisie(e.target.value)} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
      </div>

      {auNet && (
        <div className="rounded-lg bg-[var(--surface-creuse)] p-3 text-sm" aria-live="polite">
          {calcul ? (
            <>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                {(
                  [
                    ["Salaire brut", calcul.brut, true],
                    ["Net à payer", calcul.net, true],
                    ["Coût pour l'entreprise", calcul.coutTotal, true],
                    ["CNPS et CMU, part salariale", calcul.cnpsSalarie + calcul.cmuSalarie, false],
                    ["Impôt sur salaire (ITS)", calcul.impot, false],
                    ["Charges et taxes patronales", calcul.chargesPatronales + calcul.taxesEmployeur, false],
                  ] as const
                ).map(([libelle, montant, fort]) => (
                  <div key={libelle}>
                    <dt className="text-xs text-[var(--encre-faible)]">{libelle}</dt>
                    <dd className={`chiffres ${fort ? "text-base font-bold" : "font-medium"}`}>
                      {fmt(montant)} {symboleCourt()}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-[var(--encre-faible)]">Mois complet, {libelleParts(partsFiscales)}, sans prime ni retenue.</p>
            </>
          ) : (
            <p className={resultat ? "text-danger-600" : "text-[var(--encre-faible)]"}>
              {resultat && "erreur" in resultat ? resultat.erreur : "Saisissez le montant convenu : le brut, le net et le coût pour l'entreprise s'affichent ici."}
            </p>
          )}
          {!verifie && <p className="mt-2 text-xs text-alerte-600">Le barème de paie n&apos;est pas encore attesté : ces montants peuvent changer. Il se contrôle dans Paie, onglet Barème.</p>}
        </div>
      )}
    </div>
  );
}

/** Le salaire convenu sur la fiche d'un collaborateur, modifiable. */
export function FormulaireRemuneration({
  employeId,
  salaireBase,
  netConvenu,
  ...paie
}: PaieDuPays & { employeId: string; salaireBase: number; netConvenu: number | null; partsFiscales: number }) {
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [enCours, demarrer] = useTransition();
  const router = useRouter();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const donnees = new FormData(e.currentTarget);
        demarrer(async () => {
          const r = await modifierRemuneration(employeId, { mode: donnees.get("modeSalaire") === "net" ? "net" : "brut", montant: String(donnees.get("salaireBase") ?? "") });
          setResultat(r);
          if (r.ok) router.refresh();
        });
      }}
      className="space-y-4"
    >
      <SalaireConvenu {...paie} modeInitial={netConvenu === null ? "brut" : "net"} montantInitial={montantEnSaisie(netConvenu ?? (salaireBase || null))} />
      <div className="flex flex-wrap items-center justify-end gap-3">
        <p className="mr-auto text-xs text-[var(--encre-faible)]">Vaut pour la prochaine paie préparée. Un bulletin déjà validé ne change pas.</p>
        <Retour resultat={resultat} />
        <button type="submit" disabled={enCours} className="h-cible rounded-lg bg-marque-500 px-5 text-sm font-semibold text-white disabled:opacity-50">
          {enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
}
