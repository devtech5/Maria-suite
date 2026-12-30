"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP_COMPACT } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { agirSurOrdre, choisirDepartements } from "@/modules/ordres-mission/actions";
import { MOTIF_OBLIGATOIRE, type ActionOrdre } from "@/modules/ordres-mission/regles";

const BOUTON = "h-cible rounded-lg px-3.5 text-sm font-semibold disabled:opacity-50";
const PLEIN = `${BOUTON} bg-marque-600 text-white hover:bg-marque-700`;
const BORDE = `${BOUTON} border border-[var(--filet)] hover:bg-[var(--surface-creuse)]`;

type Decision = Exclude<ActionOrdre, "soumettre">;
const LIBELLE: Record<Decision, string> = {
  reviser: "Marquer révisé",
  valider: "Valider",
  regler: "Mettre en paiement",
  renvoyer: "Renvoyer pour correction",
  rejeter: "Rejeter",
  annuler: "Annuler la mission",
};
const SUITE: Partial<Record<Decision, string>> = {
  reviser: "La direction le valide ensuite.",
  valider: "Il part à la comptabilité, et les missionnaires sont prévenus.",
  regler: "Un perdiem à payer s'ouvre par missionnaire, et un bon de caisse déjà approuvé pour les frais.",
};

/** Les décisions ouvertes à cette étape. Renvoyer, rejeter et annuler demandent un motif. */
export function DecisionsOrdre({ id, version, actions, total, frais, caisses, corriger }: { id: string; version: number; actions: ActionOrdre[]; total: number; frais: number; caisses: { id: string; nom: string }[]; corriger: boolean }) {
  const op = useOperation();
  const routeur = useRouter();
  const [caisse, setCaisse] = useState(caisses[0]?.id ?? "");
  const decisions = actions.filter((a): a is Decision => a !== "soumettre");
  if (decisions.length === 0 && !corriger) return null;
  const regle = decisions.includes("regler");

  async function decider(action: Decision) {
    let mot: string | null = null;
    if (MOTIF_OBLIGATOIRE.has(action)) {
      mot = await saisir({ titre: `${LIBELLE[action]} ?`, libelle: "Motif, transmis au département", minimum: 3, action: LIBELLE[action] });
      if (mot === null) return;
    } else if (!(await confirmer(`${LIBELLE[action]} : ${fmt(total)} ${symboleCourt()} ?`, { detail: SUITE[action], action: LIBELLE[action] }))) return;
    op.lancer(() => agirSurOrdre(id, version, action, mot, action === "regler" ? caisse : null));
  }

  return (
    <div className="mb-6 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
      {regle && frais > 0 && (
        <label className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          Caisse des frais ({fmt(frais)} {symboleCourt()})
          {caisses.length === 0 ? (
            <span className="text-danger-600">Ouvrez d&apos;abord une caisse dans la Trésorerie.</span>
          ) : (
            <select value={caisse} onChange={(e) => setCaisse(e.target.value)} className={CLASSE_CHAMP_COMPACT}>
              {caisses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                </option>
              ))}
            </select>
          )}
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        {decisions.map((action) => (
          <button
            key={action}
            type="button"
            disabled={op.enCours || (action === "regler" && frais > 0 && !caisse)}
            onClick={() => decider(action)}
            className={MOTIF_OBLIGATOIRE.has(action) ? (action === "renvoyer" ? BORDE : `${BORDE} text-danger-600`) : PLEIN}
          >
            {LIBELLE[action]}
          </button>
        ))}
        {corriger && (
          <button type="button" onClick={() => routeur.push(`/ordres-mission/${id}?corriger=1`)} className={BORDE}>
            Corriger l&apos;ordre
          </button>
        )}
      </div>
      <Retour resultat={op.resultat} />
    </div>
  );
}

export function ChoixDepartements({ departements }: { departements: { id: string; libelle: string; emetteur: boolean }[] }) {
  const op = useOperation();
  return (
    <form action={(d) => op.lancer(() => choisirDepartements(d))} className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
      <div className="grid gap-x-6 sm:grid-cols-2">
        {departements.map((d) => (
          <label key={d.id} className="flex min-h-cible items-center gap-3 border-b border-[var(--filet)] py-2 text-sm">
            <input type="checkbox" name="service" value={d.id} defaultChecked={d.emetteur} className="size-4 shrink-0 accent-marque-600" />
            {d.libelle}
          </label>
        ))}
      </div>
      <button type="submit" disabled={op.enCours} className={`${PLEIN} mt-4`}>
        Enregistrer
      </button>
      <Retour resultat={op.resultat} />
    </form>
  );
}
