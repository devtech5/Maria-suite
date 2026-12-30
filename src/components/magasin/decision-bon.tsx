"use client";

import { useState } from "react";

import { saisir } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { UNITES, depuisQuantite } from "@/lib/quantite";
import { annulerBon, deciderBon } from "@/modules/magasin/actions";
import type { LigneBonVue } from "@/modules/magasin/requetes";

const BOUTON = "h-cible rounded-lg px-4 text-sm font-semibold disabled:opacity-50";
const enSaisie = (q: number) => String(depuisQuantite(q)).replace(".", ",");

/** L'acceptation : on recompte, on corrige si besoin, on accepte ou on refuse. */
export function DecisionBon({ id, lignes, insuffisants }: { id: string; lignes: LigneBonVue[]; insuffisants: string[] }) {
  const op = useOperation();
  const [quantites, setQuantites] = useState<Record<string, string>>(() => Object.fromEntries(lignes.map((l) => [l.id, enSaisie(l.quantite)])));
  const [note, setNote] = useState("");
  const ecart = lignes.some((l) => quantites[l.id].trim().replace(".", ",") !== enSaisie(l.quantite));
  return (
    <section className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm sm:p-5">
      <h2 className="font-bold">Votre décision</h2>
      <p className="mt-0.5 text-sm text-[var(--encre-douce)]">Vérifiez les quantités comptées, puis acceptez : le stock sera mis à jour.</p>
      {insuffisants.length > 0 && <p className="mt-3 rounded-xl bg-alerte-50 px-3 py-2.5 text-sm text-alerte-600">Il n&apos;y a pas autant en magasin, d&apos;après les bons acceptés : {insuffisants.join(" ; ")}. Une entrée a peut-être été oubliée.</p>}
      <ul className="mt-3 divide-y divide-[var(--filet)]">
        {lignes.map((l) => (
          <li key={l.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0 text-sm font-medium">{l.designation}</span>
            <span className="flex shrink-0 items-center gap-2 text-sm">
              <input
                aria-label={`Quantité acceptée, ${l.designation}`}
                inputMode="decimal"
                value={quantites[l.id]}
                onChange={(e) => setQuantites((q) => ({ ...q, [l.id]: e.target.value }))}
                className="chiffres h-cible w-24 rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-3 text-right"
              />
              <span className="w-6 text-[var(--encre-faible)]">{UNITES[l.unite].abrege}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-3">
        <Champ libelle={ecart ? "Pourquoi cet écart ?" : "Observation (facultatif)"}>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <Retour resultat={op.resultat} />
      <div className="mt-4 grid gap-2 sm:flex">
        <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => deciderBon(id, true, note, quantites))} className={`${BOUTON} bg-marque-600 text-white hover:bg-marque-700`}>
          Accepter le bon
        </button>
        <button
          type="button"
          disabled={op.enCours}
          onClick={async () => {
            const motif = await saisir({ titre: "Refuser ce bon ?", libelle: "Pourquoi (l'auteur le lira)", minimum: 3, maximum: 500, action: "Refuser" });
            if (motif) op.lancer(() => deciderBon(id, false, motif, {}));
          }}
          className={`${BOUTON} border border-[var(--filet)] text-danger-600 hover:bg-[var(--surface-creuse)]`}
        >
          Refuser
        </button>
      </div>
    </section>
  );
}

export function BoutonAnnulerBon({ id, numero, accepte }: { id: string; numero: string; accepte: boolean }) {
  const op = useOperation();
  return (
    <div>
      <button
        type="button"
        disabled={op.enCours}
        onClick={async () => {
          const motif = await saisir({ titre: `Annuler ${numero} ?`, detail: accepte ? "Le stock revient à ce qu'il était avant ce bon." : undefined, libelle: "Motif", minimum: 3, maximum: 500, action: "Annuler le bon" });
          if (motif) op.lancer(() => annulerBon(id, motif));
        }}
        className={`${BOUTON} border border-[var(--filet)] text-danger-600 hover:bg-[var(--surface-creuse)]`}
      >
        Annuler le bon
      </button>
      <Retour resultat={op.resultat} />
    </div>
  );
}
