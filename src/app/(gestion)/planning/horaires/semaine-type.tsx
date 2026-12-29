"use client";

import Link from "next/link";
import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { arreterSemaineType, attribuerSemaineType } from "@/modules/planning/agenda-actions";
import type { LigneProgramme } from "@/modules/planning/agenda-regles";

import { GrilleProgramme } from "../programmes";

const jourCourt = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;

/** La semaine type que suit une personne : choisie dans la bibliothèque, à partir d'un jour. */
export function SemaineTypeDe({
  userId,
  programmes,
  suivies,
  aujourdhui,
}: {
  userId: string;
  programmes: { id: string; nom: string; lignes: LigneProgramme[] }[];
  suivies: { id: string; programmeId: string; nom: string; debut: string; fin: string | null }[];
  aujourdhui: string;
}) {
  const { resultat, enCours, lancer } = useOperation();
  const [choix, setChoix] = useState(suivies[0]?.programmeId ?? programmes[0]?.id ?? "");
  const apercu = programmes.find((p) => p.id === choix);
  return (
    <section className="rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Semaine type</h2>
        <Link href="/planning/horaires/semaines" className="text-sm font-medium text-marque-600 hover:underline">
          Voir toutes les semaines types
        </Link>
      </div>
      {suivies.map((s) => (
        <p key={s.id} className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-sm">
          <span className="min-w-0 flex-1 basis-52">
            <strong>{s.nom}</strong>, {s.debut <= aujourdhui ? "depuis le" : "à partir du"} {jourCourt(s.debut)}
            {s.fin && `, jusqu'au ${jourCourt(s.fin)}`}
          </span>
          <button type="button" disabled={enCours} onClick={() => lancer(() => arreterSemaineType(s.id))} className="h-9 rounded-lg px-2 text-sm font-medium text-danger-600 hover:bg-danger-50">
            Retirer
          </button>
        </p>
      ))}
      {programmes.length === 0 ? (
        <p className="text-sm text-[var(--encre-faible)]">Aucune semaine type n&apos;est encore enregistrée. La direction ou son assistant(e) en crée à partir des modèles fournis.</p>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              lancer(() => attribuerSemaineType(d));
            }}
            className="grid items-end gap-3 sm:grid-cols-[1fr_auto_auto_auto]"
          >
            <input type="hidden" name="userId" value={userId} />
            <Champ libelle="Suivre">
              <select name="programmeId" value={choix} onChange={(e) => setChoix(e.target.value)} className={CLASSE_CHAMP}>
                {programmes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nom}
                  </option>
                ))}
              </select>
            </Champ>
            <Champ libelle="À partir du">
              <input type="date" name="debut" required defaultValue={aujourdhui} className={CLASSE_CHAMP} />
            </Champ>
            <Champ libelle="Jusqu'au (facultatif)">
              <input type="date" name="fin" className={CLASSE_CHAMP} />
            </Champ>
            <button type="submit" disabled={enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
              Inscrire au planning
            </button>
          </form>
          {apercu && (
            <div className="mt-4">
              <GrilleProgramme lignes={apercu.lignes} />
            </div>
          )}
        </>
      )}
      <Retour resultat={resultat} />
    </section>
  );
}
