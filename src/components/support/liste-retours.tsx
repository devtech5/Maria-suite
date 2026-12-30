"use client";

import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ, Pastille, type TonPastille } from "@/components/ui/primitives";
import { dateLocale } from "@/lib/reglages";
import { repondreRetour } from "@/modules/support/actions";
import type { RetourVue } from "@/modules/support/donnees";
import { NATURES, REPONSE_MAX, STATUTS, type Statut } from "@/modules/support/regles";

const TON: Record<Statut, TonPastille> = { nouveau: "alerte", etudie: "marque", prevu: "marque", regle: "valide", refuse: "neutre" };
const JOUR = dateLocale({ dateStyle: "medium" });

/** Les retours, réponse comprise. `avecAuteur` : listes communes ; `repondre` : pour qui les traite. */
export function ListeRetours({ liste, avecAuteur = false, repondre = false, reliee = false }: { liste: RetourVue[]; avecAuteur?: boolean; repondre?: boolean; reliee?: boolean }) {
  return (
    <ul className="space-y-3">
      {liste.map((r) => (
        <li key={r.id} className="rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <div className="min-w-0 flex-1 basis-60">
              <p className="break-words font-semibold" translate="no">
                {r.titre}
              </p>
              <p className="text-sm text-[var(--encre-douce)]">
                <span className="chiffres">{r.numero}</span>
                {" · "}
                <span>{NATURES[r.nature]}</span>
                {r.ecran && (
                  <>
                    {" · "}
                    <span>{r.ecran}</span>
                  </>
                )}
                {" · "}
                {JOUR.format(r.creeLe)}
                {avecAuteur && (
                  <>
                    {" · "}
                    <span translate="no">{r.de}</span>
                  </>
                )}
              </p>
            </div>
            <Pastille ton={TON[r.statut]}>{STATUTS[r.statut]}</Pastille>
          </div>
          <p className="mt-2 whitespace-pre-line break-words text-sm" translate="no">
            {r.description}
          </p>
          {r.reponse && (
            <div className="mt-3 rounded-xl bg-[var(--surface-creuse)] px-3 py-2.5 text-sm">
              <p className="font-semibold">Réponse</p>
              <p className="mt-0.5 whitespace-pre-line break-words" translate="no">
                {r.reponse}
              </p>
            </div>
          )}
          {reliee && !r.transmisLe && <p className="mt-2 text-xs text-[var(--encre-faible)]">En attente d&apos;envoi à l&apos;éditeur.</p>}
          {repondre && <Reponse key={`${r.statut}-${r.reponse}`} retour={r} />}
        </li>
      ))}
    </ul>
  );
}

function Reponse({ retour: r }: { retour: RetourVue }) {
  const op = useOperation();
  const [ouvert, setOuvert] = useState(false);
  const [statut, setStatut] = useState<Statut>(r.statut === "nouveau" ? "etudie" : r.statut);
  const [mot, setMot] = useState(r.reponse ?? "");
  if (!ouvert) {
    return (
      <div className="actions-ligne mt-3 flex">
        <button type="button" onClick={() => setOuvert(true)} className="h-9 rounded-lg border border-[var(--filet)] px-3 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
          {r.statut === "nouveau" ? "Répondre" : "Modifier la réponse"}
        </button>
      </div>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        op.lancer(() => repondreRetour(r.id, statut, mot));
      }}
      className="mt-3 space-y-3 border-t border-[var(--filet)] pt-3"
    >
      <Champ libelle="Où en est-on ?">
        <select value={statut} onChange={(e) => setStatut(e.target.value as Statut)} className={`${CLASSE_CHAMP} sm:max-w-xs`}>
          {(Object.entries(STATUTS) as [Statut, string][]).map(([cle, libelle]) => (
            <option key={cle} value={cle}>
              {libelle}
            </option>
          ))}
        </select>
      </Champ>
      <Champ libelle={statut === "refuse" ? "Pourquoi" : "Réponse (facultatif)"}>
        <textarea value={mot} onChange={(e) => setMot(e.target.value)} required={statut === "refuse"} maxLength={REPONSE_MAX} rows={3} className={`${CLASSE_CHAMP} h-auto! py-2`} />
      </Champ>
      <div className="flex gap-2">
        <button type="submit" disabled={op.enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
          {op.enCours ? "Envoi…" : "Envoyer la réponse"}
        </button>
        <button type="button" onClick={() => setOuvert(false)} className="h-cible rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
          Annuler
        </button>
      </div>
      <Retour resultat={op.resultat} />
    </form>
  );
}
