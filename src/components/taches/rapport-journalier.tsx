"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Retour, useOperation, type Resultat } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { enregistrerRapport, examinerRapport } from "@/modules/taches/rapports-actions";
import { LIBELLE_STATUT_LIGNE, formatDuree, type LigneRapport, type StatutLigne } from "@/modules/taches/rapports-regles";

const CLASSE_ZONE = `${CLASSE_CHAMP} h-auto py-2`;
const STATUTS: StatutLigne[] = ["en_cours", "terminee", "bloquee"];
const QUARTS = [0, 15, 30, 45];

/** Choisir le jour : un sélecteur de date qui recharge la page. */
export function ChoixJourRapport({ jour, min, max, chemin }: { jour: string; min?: string; max: string; chemin: string }) {
  const routeur = useRouter();
  return (
    <input
      type="date"
      value={jour}
      min={min}
      max={max}
      aria-label="Jour"
      onChange={(e) => e.target.value && routeur.push(`${chemin}?jour=${e.target.value}`)}
      className={`${CLASSE_CHAMP} w-auto`}
    />
  );
}

type LigneSaisie = LigneRapport & { cle: number };

/**
 * Le rapport du jour, en saisie. Les tâches du collaborateur sont déjà
 * listées : il met l'avancement, le temps passé et un mot sur celles qu'il a
 * touchées ; les autres restent vides et ne sont pas enregistrées. Il ajoute
 * ce qu'il a fait hors des tâches (réunion, visite, dépannage).
 */
export function FormulaireRapport({
  jour,
  lignesInitiales,
  difficultes,
  prevuDemain,
  dejaSoumis,
}: {
  jour: string;
  lignesInitiales: LigneRapport[];
  difficultes: string | null;
  prevuDemain: string | null;
  dejaSoumis: boolean;
}) {
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [enCours, demarrer] = useTransition();
  const routeur = useRouter();
  const [lignes, setLignes] = useState<LigneSaisie[]>(() => lignesInitiales.map((l, i) => ({ ...l, cle: i })));
  const [suivante, setSuivante] = useState(lignesInitiales.length);

  const changer = <K extends keyof LigneRapport>(cle: number, champ: K, v: LigneRapport[K]) =>
    setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, [champ]: v, ...(champ === "statut" && v === "terminee" ? { avancement: 100 } : {}) } : l)));
  const ajouter = () => {
    setLignes((ls) => [...ls, { cle: suivante, tacheId: null, numero: null, libelle: "", statut: "terminee", avancement: null, minutes: 0, commentaire: "" }]);
    setSuivante((n) => n + 1);
  };
  const total = lignes.reduce((s, l) => s + l.minutes, 0);

  const envoyer = (d: FormData) => {
    setResultat(null);
    const intention = d.get("intention");
    demarrer(async () => {
      if (intention === "soumettre" && !(await confirmer("Soumettre le rapport à votre responsable ?", { detail: "Les tâches marquées terminées seront terminées avec votre commentaire pour compte rendu." }))) return;
      d.set("lignes", JSON.stringify(lignes.map((l): LigneRapport => ({ tacheId: l.tacheId, numero: l.numero, libelle: l.libelle, statut: l.statut, avancement: l.avancement, minutes: l.minutes, commentaire: l.commentaire }))));
      const r = await enregistrerRapport(d);
      setResultat(r);
      if (r.ok) routeur.refresh();
    });
  };

  return (
    <form action={envoyer} className="space-y-5">
      <input type="hidden" name="jour" value={jour} />
      <div className="overflow-x-auto rounded-2xl border border-[var(--filet)] bg-[var(--surface)] shadow-sm">
        <table className="w-full min-w-[860px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-[11px] font-bold uppercase tracking-wider text-[var(--encre-faible)]">
              <th className="border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3 py-2.5">Tâche ou activité</th>
              <th className="w-36 border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3 py-2.5">Statut ce soir</th>
              <th className="w-28 border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3 py-2.5">Avancement</th>
              <th className="w-44 border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3 py-2.5">Temps passé</th>
              <th className="border-b border-[var(--filet)] bg-[var(--surface-creuse)] px-3 py-2.5">Ce que j&apos;ai fait</th>
              <th className="w-10 border-b border-[var(--filet)] bg-[var(--surface-creuse)]" />
            </tr>
          </thead>
          <tbody>
            {lignes.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-[var(--encre-douce)]">
                  Aucune tâche ouverte à votre nom. Ajoutez ce que vous avez fait aujourd&apos;hui.
                </td>
              </tr>
            )}
            {lignes.map((l) => (
              <tr key={l.cle} className="align-top">
                <td className="border-b border-[var(--filet)] px-3 py-2">
                  {l.tacheId ? (
                    <>
                      <p className="font-semibold">{l.libelle}</p>
                      <p className="chiffres text-xs text-[var(--encre-faible)]">{l.numero}</p>
                    </>
                  ) : (
                    <input value={l.libelle} onChange={(e) => changer(l.cle, "libelle", e.target.value)} placeholder="Réunion, visite de chantier, dépannage…" maxLength={200} aria-label="Activité" className={CLASSE_CHAMP} />
                  )}
                </td>
                <td className="border-b border-[var(--filet)] px-3 py-2">
                  <select value={l.statut} onChange={(e) => changer(l.cle, "statut", e.target.value as StatutLigne)} aria-label="Statut" className={CLASSE_CHAMP}>
                    {STATUTS.map((s) => (
                      <option key={s} value={s}>
                        {LIBELLE_STATUT_LIGNE[s]}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="border-b border-[var(--filet)] px-3 py-2">
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={5}
                      inputMode="numeric"
                      value={l.avancement ?? ""}
                      disabled={l.statut === "terminee"}
                      onChange={(e) => changer(l.cle, "avancement", e.target.value === "" ? null : Math.max(0, Math.min(100, Math.trunc(Number(e.target.value)))))}
                      aria-label="Avancement en %"
                      className={CLASSE_CHAMP}
                    />
                    <span className="text-[var(--encre-douce)]">%</span>
                  </div>
                </td>
                <td className="border-b border-[var(--filet)] px-3 py-2">
                  <div className="flex items-center gap-1">
                    <select value={Math.floor(l.minutes / 60)} onChange={(e) => changer(l.cle, "minutes", Number(e.target.value) * 60 + (l.minutes % 60))} aria-label="Heures" className={CLASSE_CHAMP}>
                      {Array.from({ length: 15 }, (_, h) => (
                        <option key={h} value={h}>
                          {h} h
                        </option>
                      ))}
                    </select>
                    <select value={l.minutes % 60} onChange={(e) => changer(l.cle, "minutes", Math.floor(l.minutes / 60) * 60 + Number(e.target.value))} aria-label="Minutes" className={CLASSE_CHAMP}>
                      {QUARTS.map((m) => (
                        <option key={m} value={m}>
                          {String(m).padStart(2, "0")}
                        </option>
                      ))}
                    </select>
                  </div>
                </td>
                <td className="border-b border-[var(--filet)] px-3 py-2">
                  <textarea value={l.commentaire} onChange={(e) => changer(l.cle, "commentaire", e.target.value)} rows={2} maxLength={1000} aria-label="Ce que j'ai fait" className={CLASSE_ZONE} />
                </td>
                <td className="border-b border-[var(--filet)] px-1 py-2">
                  {!l.tacheId && (
                    <button type="button" onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))} aria-label="Retirer la ligne" className="size-cible rounded-lg text-[var(--encre-faible)] hover:bg-[var(--surface-creuse)] hover:text-danger-600">
                      ×
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="px-3 py-2.5" colSpan={3}>
                <button type="button" onClick={ajouter} className="text-sm font-semibold text-marque-700 hover:underline">
                  + Ajouter une activité hors tâche
                </button>
              </td>
              <td className="chiffres px-3 py-2.5 font-bold" colSpan={3}>
                Total : {formatDuree(total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Difficultés ou blocages">
          <textarea name="difficultes" defaultValue={difficultes ?? ""} rows={3} maxLength={2000} className={CLASSE_ZONE} />
        </Champ>
        <Champ libelle="Prévu demain">
          <textarea name="prevuDemain" defaultValue={prevuDemain ?? ""} rows={3} maxLength={2000} className={CLASSE_ZONE} />
        </Champ>
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        <button type="submit" name="intention" value="enregistrer" disabled={enCours} className="h-cible rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50">
          Enregistrer le brouillon
        </button>
        <button type="submit" name="intention" value="soumettre" disabled={enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
          {dejaSoumis ? "Soumettre à nouveau" : "Soumettre à mon responsable"}
        </button>
      </div>
      <Retour resultat={resultat} />
    </form>
  );
}

/** Valider ou renvoyer un rapport soumis. */
export function ExamenRapport({ rapportId }: { rapportId: string }) {
  const { resultat, enCours, lancer } = useOperation();
  return (
    <div className="print:hidden">
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={enCours}
          onClick={async () => {
            const motif = await saisir({ titre: "Renvoyer le rapport", libelle: "Ce qu'il faut reprendre", minimum: 3, maximum: 1000, action: "Renvoyer" });
            if (motif) lancer(() => examinerRapport(rapportId, "renvoyer", motif));
          }}
          className="h-cible rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50"
        >
          Renvoyer
        </button>
        <button
          type="button"
          disabled={enCours}
          onClick={async () => {
            const mot = await saisir({ titre: "Valider le rapport", libelle: "Un mot pour le collaborateur (facultatif)", minimum: 0, maximum: 1000, action: "Valider" });
            if (mot !== null) lancer(() => examinerRapport(rapportId, "valider", mot));
          }}
          className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50"
        >
          Valider le rapport
        </button>
      </div>
      <Retour resultat={resultat} />
    </div>
  );
}
