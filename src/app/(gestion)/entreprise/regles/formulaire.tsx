"use client";

import { useMemo, useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP } from "@/components/ui/primitives";
import { fmtEntier } from "@/lib/format";
import { GROUPES_PARAMETRES, heureTexte, PARAMETRES, type CleParametre, type Parametre } from "@/lib/parametres";
import { modifierParametres } from "@/lib/reglages-actions";

const CLES = Object.keys(PARAMETRES) as CleParametre[];
const enChamp = (r: Parametre, v: number) => (r.unite === "heure" ? `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}` : String(v));
const duChamp = (r: Parametre, s: string): number | null => {
  if (r.unite !== "heure") return /^\d{1,6}$/.test(s) ? Number(s) : null;
  const m = /^(\d{2}):(\d{2})/.exec(s);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
const lisible = (r: Parametre, v: number) => (r.unite === "heure" ? heureTexte(v) : fmtEntier(v));
const sansAccent = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function FormulaireRegles({ initial }: { initial: Record<CleParametre, number> }) {
  const op = useOperation();
  const depart = useMemo(() => Object.fromEntries(CLES.map((c) => [c, enChamp(PARAMETRES[c], initial[c])])) as Record<CleParametre, string>, [initial]);
  const [saisie, setSaisie] = useState(depart);
  const [cherche, setCherche] = useState("");
  const poser = (cle: CleParametre, valeur: string) => setSaisie((s) => ({ ...s, [cle]: valeur }));

  const fautive = CLES.find((c) => {
    const v = duChamp(PARAMETRES[c], saisie[c]);
    return v === null || v < PARAMETRES[c].min || v > PARAMETRES[c].max;
  });
  const modifiees = CLES.filter((c) => saisie[c] !== depart[c]).length;
  const mots = sansAccent(cherche.trim());
  const groupes = Object.entries(GROUPES_PARAMETRES)
    .map(([cle, g]) => ({
      cle,
      titre: g.titre,
      regles: (Object.entries(g.regles) as [CleParametre, Parametre][]).filter(([, r]) => !mots || sansAccent(`${g.titre} ${r.libelle} ${r.precision ?? ""}`).includes(mots)),
    }))
    .filter((g) => g.regles.length > 0);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (fautive) return;
        op.lancer(() => modifierParametres(Object.fromEntries(CLES.map((c) => [c, duChamp(PARAMETRES[c], saisie[c])!]))), () => void window.setTimeout(() => window.location.reload(), 900));
      }}
      className="space-y-5"
    >
      <input type="search" value={cherche} onChange={(e) => setCherche(e.target.value)} placeholder="Chercher une règle" aria-label="Chercher une règle" className={`${CLASSE_CHAMP} sm:max-w-sm`} />
      {groupes.length === 0 && <p className="text-sm text-[var(--encre-faible)]">Aucune règle ne répond à cette recherche.</p>}
      {groupes.map((g) => (
        <section key={g.cle} className="rounded-xl border border-[var(--filet)] bg-[var(--surface)]">
          <h2 className="border-b border-[var(--filet)] px-4 py-3 text-sm font-semibold sm:px-6">{g.titre}</h2>
          <ul className="divide-y divide-[var(--filet)]">
            {g.regles.map(([cle, r]) => {
              const v = duChamp(r, saisie[cle]);
              const refus = v === null || v < r.min || v > r.max;
              return (
                <li key={cle} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-6 sm:px-6">
                  <label htmlFor={`regle-${cle}`} className="min-w-0 flex-1 text-sm">
                    <span className="block">{r.libelle}</span>
                    {r.precision && <span className="mt-0.5 block text-xs text-[var(--encre-faible)]">{r.precision}</span>}
                  </label>
                  <div className="sm:w-64 sm:shrink-0">
                    <div className="flex items-center gap-2.5">
                      <input
                        id={`regle-${cle}`}
                        type={r.unite === "heure" ? "time" : "number"}
                        inputMode={r.unite === "heure" ? undefined : "numeric"}
                        min={r.unite === "heure" ? enChamp(r, r.min) : r.min}
                        max={r.unite === "heure" ? enChamp(r, r.max) : r.max}
                        value={saisie[cle]}
                        onChange={(e) => poser(cle, e.target.value)}
                        aria-invalid={refus || undefined}
                        aria-describedby={`aide-${cle}`}
                        className={`${CLASSE_CHAMP} ${r.unite === "heure" ? "w-36!" : "w-28!"} shrink-0 tabular-nums`}
                      />
                      {r.unite !== "heure" && <span className="text-sm text-[var(--encre-faible)]">{r.unite}</span>}
                    </div>
                    <p id={`aide-${cle}`} className={`mt-1 text-xs ${refus ? "font-medium text-danger-600" : "text-[var(--encre-faible)]"}`}>
                      {refus ? (
                        `Entre ${lisible(r, r.min)} et ${lisible(r, r.max)}.`
                      ) : v !== r.depart ? (
                        <>
                          <span>{`Au départ : ${lisible(r, r.depart)}.`}</span>{" "}
                          <button type="button" onClick={() => poser(cle, enChamp(r, r.depart))} className="font-semibold text-marque-600 underline-offset-2 hover:underline">
                            Rétablir
                          </button>
                        </>
                      ) : null}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <div className="sticky bottom-0 z-10 -mx-1 border-t border-[var(--filet)] bg-[var(--fond)] px-1 py-3 shadow-[0_3rem_0_0_var(--fond)]">
        <Retour resultat={op.resultat} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <button type="submit" disabled={op.enCours || modifiees === 0 || fautive !== undefined} className="h-cible w-full rounded-lg bg-marque-600 px-5 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto">
            {op.enCours ? "Enregistrement…" : "Enregistrer"}
          </button>
          <p className={`text-xs text-[var(--encre-faible)] ${fautive ? "" : "hidden sm:block"}`}>
            {fautive ? `À corriger : ${PARAMETRES[fautive].libelle.toLowerCase()}.` : "Une règle vaut dès l'enregistrement. Ce qui est déjà validé, signé ou publié ne change pas."}
          </p>
        </div>
      </div>
    </form>
  );
}
