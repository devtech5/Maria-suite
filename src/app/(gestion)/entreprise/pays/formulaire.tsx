"use client";

import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP, Pastille } from "@/components/ui/primitives";
import { exponentOf } from "@/lib/money";
import { couverturePays, DEVISES, PAYS, paysDe, ZONES, type EtatCouverture, type Zone } from "@/lib/pays";
import { LANGUES, symboleDevise, type Langue } from "@/lib/reglages";
import { modifierPays } from "@/lib/reglages-actions";

interface Saisie {
  pays: string;
  devise: string;
  fuseau: string;
  langue: Langue;
  tauxTva: string;
}

const ETATS: Record<EtatCouverture, { ton: "valide" | "alerte" | "neutre"; texte: string }> = {
  pret: { ton: "valide", texte: "Prêt" },
  a_regler: { ton: "alerte", texte: "À régler" },
  a_construire: { ton: "neutre", texte: "À compléter" },
};

const NOMS_DEVISES = new Intl.DisplayNames(["fr"], { type: "currency" });

/** « 19,25 » → 1925 ; NaN si ce n'est pas un taux. */
function pointsDeBase(texte: string): number {
  const t = texte.trim().replace(",", ".");
  return /^\d{1,2}(?:\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : Number.NaN;
}

export function FormulairePays({ initial, deviseFigee, fuseaux }: { initial: Saisie; deviseFigee: boolean; fuseaux: string[] }) {
  const op = useOperation();
  const [v, setV] = useState(initial);
  const pays = paysDe(v.pays) ?? PAYS[0];

  /** Le pays propose ; chaque valeur reste modifiable. Une devise figée ne bouge pas. */
  const choisirPays = (code: string) => {
    const p = paysDe(code);
    if (!p) return;
    setV({ ...v, pays: code, devise: deviseFigee ? v.devise : p.devise, fuseau: p.fuseau, tauxTva: p.tauxBp === null ? "" : String(p.tauxBp / 100).replace(".", ",") });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const tauxTva = pointsDeBase(v.tauxTva);
          op.lancer(async () => (Number.isNaN(tauxTva) ? { ok: false as const, message: "Taux de taxe : un nombre, avec deux décimales au plus." } : modifierPays({ ...v, tauxTva })));
        }}
        className="space-y-5 self-start rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 sm:p-6"
      >
        <Champ libelle="Pays de l'entreprise">
          <select value={v.pays} onChange={(e) => choisirPays(e.target.value)} className={CLASSE_CHAMP}>
            {(Object.keys(ZONES) as Zone[]).map((z) => (
              <optgroup key={z} label={ZONES[z]}>
                {PAYS.filter((p) => p.zone === z).map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.nom}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Champ>
        <Champ libelle="Monnaie" precision={deviseFigee ? "Figée : des montants sont déjà enregistrés dans cette monnaie." : `Écrite « ${symboleDevise(v.devise)} » à côté des montants.`}>
          <select value={v.devise} disabled={deviseFigee} onChange={(e) => setV({ ...v, devise: e.target.value })} className={`${CLASSE_CHAMP} disabled:opacity-60`}>
            {DEVISES.map((d) => (
              <option key={d} value={d}>
                {d} · {NOMS_DEVISES.of(d)}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle={`Taux proposé (${pays.taxe}), en %`} precision="Repris sur chaque nouvel article ou nouvelle ligne. À confirmer avec votre comptable.">
          <input required inputMode="decimal" value={v.tauxTva} onChange={(e) => setV({ ...v, tauxTva: e.target.value })} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Heure locale" precision="Pour les pointages, les rendez-vous et les dates des documents.">
          <select value={v.fuseau} onChange={(e) => setV({ ...v, fuseau: e.target.value })} className={CLASSE_CHAMP}>
            {[...new Set([v.fuseau, ...fuseaux])].map((f) => (
              <option key={f} value={f}>
                {f.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Langue des écrans et des documents" precision="Pour tout le monde. Ce que vos équipes écrivent n'est pas traduit.">
          <select value={v.langue} onChange={(e) => setV({ ...v, langue: e.target.value as Langue })} className={CLASSE_CHAMP} translate="no">
            {(Object.keys(LANGUES) as Langue[]).map((l) => (
              <option key={l} value={l}>
                {LANGUES[l]}
              </option>
            ))}
          </select>
        </Champ>
        <Retour resultat={op.resultat} />
        <button type="submit" disabled={op.enCours} className="h-cible w-full rounded-lg bg-marque-600 px-5 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto">
          {op.enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
      </form>

      <section aria-labelledby="couverture" className="self-start rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 sm:p-6">
        <h2 id="couverture" className="text-base font-semibold">
          Ce que l&apos;application couvre : {pays.nom}
        </h2>
        <ul className="mt-3 divide-y divide-[var(--filet)]">
          {couverturePays(pays, exponentOf(v.devise) === 0).map((c) => (
            <li key={c.sujet} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{c.sujet}</p>
                <p className="mt-0.5 text-sm text-[var(--encre-douce)]">{c.detail}</p>
              </div>
              <span className="shrink-0">
                <Pastille ton={ETATS[c.etat].ton}>{ETATS[c.etat].texte}</Pastille>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-[var(--encre-faible)]">
          {PAYS.length} pays reconnus. Documents : {pays.identifiantFiscalLong}, {pays.registre}. Indicatif téléphonique : +{pays.indicatif}.
        </p>
      </section>
    </div>
  );
}
