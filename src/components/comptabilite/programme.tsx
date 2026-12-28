"use client";

import Link from "next/link";
import { useState } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { ajouterObligation, cocherTache, honorerObligation, retirerObligation } from "@/modules/comptabilite/programme-actions";
import { MODELES_OBLIGATION, PERIODICITES, prochaineDate, type Periodicite, type TacheProgramme } from "@/modules/comptabilite/programme-regles";

/** Une tâche du programme : case à cocher, liens vers les écrans où elle se fait. */
export function TacheComptable({ tache, quand, actuel, fait, par, gerer }: { tache: TacheProgramme; quand: string; actuel: boolean; fait: boolean; par: string | null; gerer: boolean }) {
  const op = useOperation();
  return (
    <li className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 ${actuel ? "bg-[var(--surface-creuse)]" : ""}`}>
      <label className="flex min-w-0 flex-1 basis-60 cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={fait}
          disabled={!gerer || op.enCours}
          onChange={(e) => op.lancer(() => cocherTache(tache.cle, e.target.checked))}
          className="mt-0.5 size-5 shrink-0 accent-[var(--color-marque-600)]"
        />
        <span className="min-w-0">
          <span className="block text-xs font-semibold text-[var(--encre-faible)]">
            {quand}
            {actuel && " · aujourd'hui"}
          </span>
          <span className={`block text-sm ${fait ? "text-[var(--encre-faible)] line-through" : "font-medium"}`}>{tache.libelle}</span>
          {fait && par && <span className="block text-xs text-[var(--encre-faible)]">Fait par {par}</span>}
        </span>
      </label>
      <span className="flex flex-wrap gap-2">
        {tache.liens.map((l) => (
          <Link key={l.href} href={l.href} className="rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-creuse)]">
            {l.libelle}
          </Link>
        ))}
      </span>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </li>
  );
}

export function AjouterObligation({ aujourdhui }: { aujourdhui: string }) {
  return (
    <FormulaireRepliable libelle="Ajouter une obligation" titre="Obligation à suivre" presentation="ample" action={ajouterObligation}>
      <ChampsObligation aujourdhui={aujourdhui} />
    </FormulaireRepliable>
  );
}

function ChampsObligation({ aujourdhui }: { aujourdhui: string }) {
  const [v, setV] = useState({ libelle: "", organisme: "", periodicite: "annuelle" as Periodicite, echeance: "", notes: "" });
  const champ = (cle: keyof typeof v) => ({ name: cle, value: v[cle], onChange: (e: { target: { value: string } }) => setV((s) => ({ ...s, [cle]: e.target.value })) });
  return (
    <>
      <p className="mb-2 text-sm text-[var(--encre-douce)]">La TVA, la CNPS, l&apos;impôt sur salaires et l&apos;impôt sur les bénéfices sont déjà suivis. Partez d&apos;une obligation courante, ou écrivez la vôtre.</p>
      <div className="mb-4 flex flex-wrap gap-2">
        {MODELES_OBLIGATION.map((m) => (
          <button
            key={m.libelle}
            type="button"
            onClick={() => setV({ libelle: m.libelle, organisme: m.organisme, periodicite: m.periodicite, echeance: m.jour ? prochaineDate(m.jour, aujourdhui) : "", notes: m.notes })}
            className="rounded-full border border-[var(--filet)] px-3 py-1.5 text-left text-xs font-semibold hover:bg-[var(--surface-creuse)]"
          >
            {m.libelle}
          </button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Obligation">
          <input {...champ("libelle")} required minLength={3} maxLength={160} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Organisme">
          <input {...champ("organisme")} maxLength={60} placeholder="DGI, CNPS, mairie" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Prochaine échéance" precision="À confirmer avec le comptable ou l'administration.">
          <input {...champ("echeance")} type="date" required className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Revient">
          <select {...champ("periodicite")} className={CLASSE_CHAMP}>
            {Object.entries(PERIODICITES).map(([cle, p]) => (
              <option key={cle} value={cle}>
                {p.libelle}
              </option>
            ))}
          </select>
        </Champ>
      </div>
      <div className="mt-4">
        <Champ libelle="Notes">
          <input {...champ("notes")} maxLength={500} className={CLASSE_CHAMP} />
        </Champ>
      </div>
    </>
  );
}

export function GestesObligation({ id, echeance, libelle }: { id: string; echeance: string; libelle: string }) {
  const op = useOperation();
  return (
    <span className="flex flex-col items-end gap-1">
      <span className="flex gap-2">
        <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => honorerObligation(id, echeance))} className="h-9 rounded-lg bg-marque-600 px-3 text-xs font-semibold text-white disabled:opacity-50">
          Fait
        </button>
        <button
          type="button"
          disabled={op.enCours}
          onClick={async () => {
            if (await confirmer(`Retirer « ${libelle} » du calendrier ?`, { action: "Retirer" })) op.lancer(() => retirerObligation(id));
          }}
          className="h-9 rounded-lg border border-[var(--filet)] px-3 text-xs font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50"
        >
          Retirer
        </button>
      </span>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </span>
  );
}
