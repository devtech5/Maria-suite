"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { confirmer } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, CLASSE_CHAMP_COMPACT, Champ } from "@/components/ui/primitives";
import { enregistrerEvaluation, etablirEvaluation, etablirToutes, retirerEvaluation } from "@/modules/taches/evaluations-actions";
import { LIBELLE_GENRE_PERIODE, periodeDe, type GenrePeriode } from "@/modules/taches/evaluations-regles";

const BOUTON = "h-cible rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";
const BOUTON_PRINCIPAL = "h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50";

/**
 * Choisir la période : mois, trimestre, semestre ou année civils autour d'un
 * jour, ou des dates libres. Recharge la page avec `?debut=&fin=`.
 */
export function ChoixPeriode({ debut, fin, chemin }: { debut: string; fin: string; chemin: string }) {
  const routeur = useRouter();
  const [genre, setGenre] = useState<GenrePeriode | "libre">("libre");
  const aller = (d: string, f: string) => d && f && d <= f && routeur.push(`${chemin}?debut=${d}&fin=${f}`);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Genre de période"
        value={genre}
        onChange={(e) => {
          const g = e.target.value as GenrePeriode | "libre";
          setGenre(g);
          if (g !== "libre") {
            const p = periodeDe(g, fin);
            aller(p.debut, p.fin);
          }
        }}
        className={CLASSE_CHAMP_COMPACT}
      >
        <option value="libre">Période…</option>
        {(Object.keys(LIBELLE_GENRE_PERIODE) as GenrePeriode[]).map((g) => (
          <option key={g} value={g}>
            {LIBELLE_GENRE_PERIODE[g]}
          </option>
        ))}
      </select>
      <input type="date" aria-label="Du" value={debut} max={fin} onChange={(e) => aller(e.target.value, fin)} className={`${CLASSE_CHAMP} w-auto`} />
      <span className="text-sm text-[var(--encre-douce)]">au</span>
      <input type="date" aria-label="Au" value={fin} min={debut} onChange={(e) => aller(debut, e.target.value)} className={`${CLASSE_CHAMP} w-auto`} />
    </div>
  );
}

/** « Évaluer » sur une ligne du classement : établit l'évaluation et l'ouvre. */
export function BoutonEtablir({ employeeId, debut, fin, libelle = "Évaluer" }: { employeeId: string; debut: string; fin: string; libelle?: string }) {
  const { resultat, enCours, lancer } = useOperation();
  const routeur = useRouter();
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        disabled={enCours}
        onClick={() => lancer(() => etablirEvaluation(employeeId, debut, fin), (r) => { if ("id" in r && r.id) routeur.push(`/taches/evaluations/${r.id}`); })}
        className={`${BOUTON} h-8 px-3 text-xs`}
      >
        {libelle}
      </button>
      {resultat && !resultat.ok && <Retour resultat={resultat} />}
    </span>
  );
}

/** Établir d'un coup la fiche de chaque collaborateur du classement. */
export function BoutonEtablirToutes({ debut, fin }: { debut: string; fin: string }) {
  const { resultat, enCours, lancer } = useOperation();
  return (
    <span className="inline-flex flex-col">
      <button type="button" disabled={enCours} onClick={() => lancer(() => etablirToutes(debut, fin))} className={BOUTON_PRINCIPAL}>
        Établir toutes les fiches
      </button>
      <Retour resultat={resultat} />
    </span>
  );
}

/** Établir l'évaluation d'un collaborateur choisi dans la liste, pour la période affichée. */
export function NouvelleEvaluation({ collaborateurs, debut, fin }: { collaborateurs: { id: string; nom: string; service: string | null }[]; debut: string; fin: string }) {
  const [choisi, setChoisi] = useState("");
  const { resultat, enCours, lancer } = useOperation();
  const routeur = useRouter();
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Collaborateur" value={choisi} onChange={(e) => setChoisi(e.target.value)} className={`${CLASSE_CHAMP_COMPACT} min-w-0 flex-1`}>
          <option value="">Choisir un collaborateur…</option>
          {collaborateurs.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nom}
              {c.service ? ` · ${c.service}` : ""}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={enCours || !choisi}
          onClick={() => lancer(() => etablirEvaluation(choisi, debut, fin), (r) => { if ("id" in r && r.id) routeur.push(`/taches/evaluations/${r.id}`); })}
          className={BOUTON_PRINCIPAL}
        >
          Établir l&apos;évaluation
        </button>
      </div>
      <Retour resultat={resultat} />
    </div>
  );
}

/**
 * L'appréciation de la direction sur un brouillon : note sur 20 et
 * commentaire. « Enregistrer » garde le brouillon ; « Publier » le fige et
 * prévient le collaborateur.
 */
export function FormulaireAppreciation({ id, appreciation, commentaire }: { id: string; appreciation: string; commentaire: string }) {
  const { resultat, enCours, lancer } = useOperation();
  const routeur = useRouter();
  return (
    <form
      className="space-y-3 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 print:hidden"
      onSubmit={async (e) => {
        e.preventDefault();
        const donnees = new FormData(e.currentTarget);
        const intention = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
        donnees.set("intention", intention ?? "enregistrer");
        if (intention === "publier" && !(await confirmer("Publier l'évaluation ? Le collaborateur la lira et elle ne se modifiera plus."))) return;
        lancer(() => enregistrerEvaluation(id, donnees));
      }}
    >
      <h2 className="text-sm font-semibold">Appréciation de la direction</h2>
      <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
        <Champ libelle="Note sur 20" precision="Qualité, attitude, initiative. Facultative : compte pour 30 % de la note finale.">
          <input name="appreciation" inputMode="decimal" defaultValue={appreciation} placeholder="ex. 14,5" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Commentaire">
          <textarea name="commentaire" defaultValue={commentaire} rows={4} maxLength={3000} className={`${CLASSE_CHAMP} h-auto py-2`} placeholder="Points forts, points à améliorer, objectifs pour la prochaine période" />
        </Champ>
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <button
          type="button"
          disabled={enCours}
          onClick={async () => {
            if (await confirmer("Retirer ce brouillon d'évaluation ?")) lancer(() => retirerEvaluation(id), () => routeur.push("/taches/evaluations"));
          }}
          className={`${BOUTON} text-danger-600`}
        >
          Retirer le brouillon
        </button>
        <span className="flex flex-wrap gap-2">
          <button type="submit" value="enregistrer" disabled={enCours} className={BOUTON}>
            Enregistrer et recalculer
          </button>
          <button type="submit" value="publier" disabled={enCours} className={BOUTON_PRINCIPAL}>
            Publier au collaborateur
          </button>
        </span>
      </div>
      <Retour resultat={resultat} />
    </form>
  );
}
