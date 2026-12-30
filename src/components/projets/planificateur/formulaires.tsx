"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { FormulaireRepliable, Retour, useOperation, type Resultat } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ, Pastille } from "@/components/ui/primitives";
import { fmt, fmtDateIso, fmtPeriode } from "@/lib/format";
import { nomDevise, symboleCourt } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie } from "@/lib/saisie-montant";
import { avancerLigne, deplacerLigne, enregistrerLigne, figerReference, genererDepuisDqe, importerPlanning, reglerPlanning, supprimerLigne } from "@/modules/projets/planificateur-actions";
import { LIBELLE_LIEN, TYPES_LIEN, type TypeLien } from "@/modules/projets/planificateur-regles";

import type { Affectation, LienPlanning, LigneAffichee, MembreChoix } from "./modele";

const BOUTON = "rounded-lg border border-[var(--filet)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";
const PETIT = "h-10 rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-2.5 text-sm outline-none focus:border-marque-500";

/** Garde la clé des lignes ajoutées ou retirées d'une liste de champs. */
let compteur = 0;
const cle = () => ++compteur;

interface Contexte {
  lignes: readonly LigneAffichee[];
  liens: readonly LienPlanning[];
  affectations: readonly Affectation[];
  equipe: readonly MembreChoix[];
}

function ChampsLigne({ ligne, contexte }: { ligne?: LigneAffichee; contexte: Contexte }) {
  const { lignes, liens, affectations, equipe } = contexte;
  const [nature, setNature] = useState<"tache" | "jalon">(ligne?.jalon ? "jalon" : "tache");
  const [predecesseurs, setPredecesseurs] = useState(() => liens.filter((l) => l.successeurId === ligne?.id).map((l) => ({ cle: cle(), id: l.predecesseurId, type: l.type, decalage: l.decalage })));
  const [qui, setQui] = useState(() => affectations.filter((a) => a.ligneId === ligne?.id).map((a) => ({ cle: cle(), membre: a.membreId ?? "", nom: a.membreId ? "" : a.nom, charge: a.charge })));
  const reliables = lignes.filter((l) => !l.phase && l.id !== ligne?.id);
  const phases = lignes.filter((l) => !l.jalon);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
        <Champ libelle="Nom">
          <input name="titre" required minLength={2} maxLength={200} defaultValue={ligne?.titre} placeholder="Coulage des semelles" className={CLASSE_CHAMP} />
        </Champ>
        {!ligne?.phase && (
          <Champ libelle="Nature">
            <select name="nature" value={nature} onChange={(e) => setNature(e.target.value as "tache" | "jalon")} className={CLASSE_CHAMP}>
              <option value="tache">Phase ou tâche</option>
              <option value="jalon">Jalon</option>
            </select>
          </Champ>
        )}
      </div>
      {!ligne && (
        <Champ libelle="Ranger dans" precision="Une ligne qui en contient d'autres devient une phase : ses dates et son avancement se calculent.">
          <select name="parentId" defaultValue="" className={CLASSE_CHAMP}>
            <option value="">Premier niveau</option>
            {phases.map((l) => (
              <option key={l.id} value={l.id}>
                {`${"\u2003".repeat(l.niveau)}${l.numero} ${l.titre}`.slice(0, 90)}
              </option>
            ))}
          </select>
        </Champ>
      )}
      {ligne?.phase ? (
        <p className="rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-sm text-[var(--encre-douce)]">Les dates, la durée et l&apos;avancement d&apos;une phase viennent de ses tâches.</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            {nature === "tache" && (
              <Champ libelle="Durée" precision="En jours travaillés.">
                <input name="duree" type="number" inputMode="numeric" min={1} max={3650} required defaultValue={ligne && !ligne.jalon ? ligne.saisie.duree : 1} className={`${CLASSE_CHAMP} chiffres`} />
              </Champ>
            )}
            <Champ libelle="Pas avant le" precision="Facultatif : autorisation, livraison…">
              <input name="pasAvant" type="date" defaultValue={ligne?.saisie.pasAvant ?? ""} className={CLASSE_CHAMP} />
            </Champ>
            {nature === "tache" && (
              <Champ libelle="Montant prévu" precision={`Facultatif, en ${nomDevise()} HT.`}>
                <input name="cout" inputMode={clavierMontant()} defaultValue={montantEnSaisie(ligne?.cout)} className={`${CLASSE_CHAMP} chiffres`} />
              </Champ>
            )}
          </div>

          <fieldset className="rounded-xl border border-[var(--filet)] p-3">
            <legend className="px-1 text-sm font-medium">Commence après (dépendances)</legend>
            <div className="space-y-2">
              {predecesseurs.map((p) => (
                <div key={p.cle} className="flex flex-wrap items-center gap-2">
                  <select name="lienId" aria-label="Tâche précédente" required defaultValue={p.id} className={`${PETIT} min-w-0 flex-1 basis-48`}>
                    <option value="" disabled>
                      Choisir une tâche…
                    </option>
                    {reliables.map((l) => (
                      <option key={l.id} value={l.id}>
                        {`${l.numero} ${l.titre}`.slice(0, 90)}
                      </option>
                    ))}
                  </select>
                  <select name="lienType" aria-label="Type de dépendance" defaultValue={p.type} className={PETIT}>
                    {TYPES_LIEN.map((t) => (
                      <option key={t} value={t}>
                        {LIBELLE_LIEN[t]}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-1.5 text-xs text-[var(--encre-douce)]">
                    Décalage
                    <input name="lienDecalage" type="number" min={-730} max={730} defaultValue={p.decalage} className={`${PETIT} chiffres w-20`} />j
                  </label>
                  <button type="button" onClick={() => setPredecesseurs(predecesseurs.filter((x) => x.cle !== p.cle))} className={BOUTON}>
                    Retirer
                  </button>
                </div>
              ))}
              {reliables.length === 0 ? (
                <p className="text-xs text-[var(--encre-faible)]">Aucune autre tâche à relier pour l&apos;instant.</p>
              ) : (
                <button type="button" onClick={() => setPredecesseurs([...predecesseurs, { cle: cle(), id: "", type: "fd" as TypeLien, decalage: 0 }])} className={BOUTON}>
                  + Dépendance
                </button>
              )}
            </div>
          </fieldset>

          <fieldset className="rounded-xl border border-[var(--filet)] p-3">
            <legend className="px-1 text-sm font-medium">Qui la réalise</legend>
            <div className="space-y-2">
              {qui.map((q) => (
                <div key={q.cle} className="flex flex-wrap items-center gap-2">
                  <select name="quiMembre" aria-label="Responsable" value={q.membre} onChange={(e) => setQui(qui.map((x) => (x.cle === q.cle ? { ...x, membre: e.target.value } : x)))} className={`${PETIT} min-w-0 flex-1 basis-40`}>
                    <option value="">Autre (équipe, engin, prestataire)</option>
                    {equipe.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nom}
                      </option>
                    ))}
                  </select>
                  <input
                    name="quiNom"
                    aria-label="Nom"
                    type={q.membre ? "hidden" : "text"}
                    required={!q.membre}
                    minLength={2}
                    maxLength={120}
                    defaultValue={q.nom}
                    placeholder="Équipe maçonnerie"
                    className={`${PETIT} min-w-0 flex-1 basis-40`}
                  />
                  <label className="flex items-center gap-1.5 text-xs text-[var(--encre-douce)]">
                    Charge
                    <input name="quiCharge" type="number" min={1} max={1000} defaultValue={q.charge} className={`${PETIT} chiffres w-20`} />%
                  </label>
                  <button type="button" onClick={() => setQui(qui.filter((x) => x.cle !== q.cle))} className={BOUTON}>
                    Retirer
                  </button>
                </div>
              ))}
              <button type="button" onClick={() => setQui([...qui, { cle: cle(), membre: "", nom: "", charge: 100 }])} className={BOUTON}>
                + Personne ou équipe
              </button>
            </div>
          </fieldset>
        </>
      )}
      <Champ libelle="Notes" precision="Facultatif.">
        <textarea name="notes" rows={2} maxLength={2000} defaultValue={ligne?.notes} className={`${CLASSE_CHAMP} h-auto py-2`} />
      </Champ>
    </div>
  );
}

export function AjouterLigne({ projetId, contexte }: { projetId: string; contexte: Contexte }) {
  return (
    <FormulaireRepliable libelle="+ Ajouter une ligne" titre="Nouvelle phase, tâche ou jalon" action={(d) => enregistrerLigne(projetId, null, d)} presentation="ample">
      <ChampsLigne contexte={contexte} />
    </FormulaireRepliable>
  );
}

/** La fiche d'une ligne : ce que le calcul en dit, son avancement, sa correction, sa place. */
export function FicheLigne({
  projetId,
  ligne,
  contexte,
  planifier,
  avancer,
  onFermer,
}: {
  projetId: string;
  ligne: LigneAffichee;
  contexte: Contexte;
  planifier: boolean;
  avancer: boolean;
  onFermer: () => void;
}) {
  const op = useOperation();
  const [corriger, setCorriger] = useState(false);
  const responsables = contexte.affectations.filter((a) => a.ligneId === ligne.id);
  return (
    <Fenetre ouverte titre={`${ligne.numero} ${ligne.titre}`} sousTitre={ligne.phase ? "Phase" : ligne.jalon ? "Jalon" : "Tâche"} presentation="ample" retenir={corriger} onFermer={onFermer}>
      <div className="space-y-5 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">{ligne.jalon ? fmtDateIso(ligne.fin) : `${fmtPeriode(ligne.debut, ligne.fin)} · ${ligne.duree} j`}</span>
          <Pastille ton={ligne.avancement === 100 ? "valide" : "neutre"}>{ligne.avancement} %</Pastille>
          {ligne.enRetard && <Pastille ton="danger">En retard</Pastille>}
          {ligne.critique && <Pastille ton="alerte">Critique</Pastille>}
        </div>
        <ul className="space-y-1 text-sm text-[var(--encre-douce)]">
          {!ligne.phase && ligne.avancement < 100 && (
            <li>
              {ligne.marge > 0
                ? `Marge : ${ligne.marge} jour${ligne.marge > 1 ? "s" : ""} de retard possible${ligne.marge > 1 ? "s" : ""} sans repousser la fin du projet.`
                : "Aucune marge : tout retard ici repousse la fin du projet."}
            </li>
          )}
          {ligne.refDebut && ligne.refFin && (
            <li>
              Référence : {fmtPeriode(ligne.refDebut, ligne.refFin)}
              {ligne.ecartRef ? ` (${ligne.ecartRef > 0 ? "+" : "−"}${Math.abs(ligne.ecartRef)} j)` : " (tenue)"}
            </li>
          )}
          {responsables.length > 0 && <li>Réalisée par {responsables.map((a) => `${a.nom} (${a.charge} %)`).join(", ")}</li>}
          {ligne.cout !== null && <li>Montant prévu : {fmt(ligne.cout)} {symboleCourt()} HT</li>}
          {ligne.notes && <li className="whitespace-pre-wrap">{ligne.notes}</li>}
        </ul>

        {avancer && !ligne.phase && <Avancement projetId={projetId} ligne={ligne} />}

        {planifier && (
          <div className="border-t border-[var(--filet)] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setCorriger(!corriger)} aria-expanded={corriger} className={BOUTON}>
                {corriger ? "Fermer la modification" : "Modifier la ligne"}
              </button>
              {(
                [
                  ["haut", "↑ Monter"],
                  ["bas", "↓ Descendre"],
                  ["droite", "→ Ranger sous la ligne du dessus"],
                  ["gauche", "← Sortir de la phase"],
                ] as const
              ).map(([sens, libelle]) => (
                <button key={sens} type="button" disabled={op.enCours} onClick={() => op.lancer(() => deplacerLigne(projetId, ligne.id, sens))} className={BOUTON}>
                  {libelle}
                </button>
              ))}
              <button
                type="button"
                disabled={op.enCours}
                onClick={async () => {
                  if (await confirmer(`Retirer « ${ligne.titre} » du planning ?`, { detail: ligne.phase ? "Toutes les tâches qu'elle contient partent avec elle." : "Ses dépendances partent avec elle.", action: "Retirer", danger: true }))
                    op.lancer(() => supprimerLigne(projetId, ligne.id), onFermer);
                }}
                className={`${BOUTON} text-danger-600`}
              >
                Retirer
              </button>
            </div>
            <Retour resultat={op.resultat} />
            {corriger && <Correction projetId={projetId} ligne={ligne} contexte={contexte} onFini={() => setCorriger(false)} />}
          </div>
        )}
      </div>
    </Fenetre>
  );
}

function useFormulaire(action: (d: FormData) => Promise<Resultat>, apres?: () => void) {
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [enCours, demarrer] = useTransition();
  const routeur = useRouter();
  return {
    resultat,
    enCours,
    soumettre(e: React.FormEvent<HTMLFormElement>) {
      e.preventDefault();
      const donnees = new FormData(e.currentTarget);
      demarrer(async () => {
        const r = await action(donnees);
        setResultat(r);
        if (r.ok) {
          routeur.refresh();
          apres?.();
        }
      });
    },
  };
}

function Correction({ projetId, ligne, contexte, onFini }: { projetId: string; ligne: LigneAffichee; contexte: Contexte; onFini: () => void }) {
  const f = useFormulaire((d) => enregistrerLigne(projetId, ligne.id, d), onFini);
  return (
    <form onSubmit={f.soumettre} className="mt-4">
      <ChampsLigne ligne={ligne} contexte={contexte} />
      <Retour resultat={f.resultat} />
      <div className="mt-4 flex justify-end">
        <button type="submit" disabled={f.enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
          {f.enCours ? "Enregistrement…" : "Enregistrer"}
        </button>
      </div>
    </form>
  );
}

function Avancement({ projetId, ligne }: { projetId: string; ligne: LigneAffichee }) {
  const [pct, setPct] = useState(ligne.avancement);
  const f = useFormulaire((d) => avancerLigne(projetId, ligne.id, d));
  return (
    <form onSubmit={f.soumettre} className="rounded-xl bg-[var(--surface-creuse)] p-4">
      <h3 className="mb-3 text-sm font-semibold">Relever l&apos;avancement</h3>
      <input type="hidden" name="avancement" value={pct} />
      {ligne.jalon ? (
        <div className="flex gap-2">
          {[0, 100].map((v) => (
            <button key={v} type="button" aria-pressed={pct === v} onClick={() => setPct(v)} className={`h-10 rounded-lg px-3.5 text-sm font-semibold ${pct === v ? "bg-marque-600 text-white" : "border border-[var(--filet)] bg-[var(--surface)]"}`}>
              {v === 0 ? "Pas encore atteint" : "Atteint"}
            </button>
          ))}
        </div>
      ) : (
        <label className="flex items-center gap-3">
          <input type="range" min={0} max={100} step={5} value={pct} onChange={(e) => setPct(Number(e.target.value))} aria-label="Avancement" className="h-10 min-w-0 flex-1 accent-marque-600" />
          <span className="chiffres w-14 text-right text-lg font-bold">{pct} %</span>
        </label>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        {!ligne.jalon && pct > 0 && (
          <label className="text-xs font-medium">
            Début réel
            <input name="debutReel" type="date" defaultValue={ligne.saisie.debutReel ?? ""} className={`${PETIT} mt-1 block`} />
          </label>
        )}
        {pct === 100 && (
          <label className="text-xs font-medium">
            {ligne.jalon ? "Atteint le" : "Fin réelle"}
            <input name="finReelle" type="date" defaultValue={ligne.saisie.finReelle ?? ""} className={`${PETIT} mt-1 block`} />
          </label>
        )}
        <button type="submit" disabled={f.enCours} className="ml-auto h-10 rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
          {f.enCours ? "Enregistrement…" : "Relever"}
        </button>
      </div>
      {pct > 0 && <p className="mt-2 text-xs text-[var(--encre-faible)]">Sans date, le début est celui prévu{pct === 100 ? " et la fin est aujourd'hui" : ""}.</p>}
      <Retour resultat={f.resultat} />
    </form>
  );
}

// ------------------------------------------------------------------- outils

function Remplacer({ existe }: { existe: boolean }) {
  if (!existe) return null;
  return (
    <label className="flex items-start gap-2 rounded-lg bg-alerte-50 px-3 py-2.5 text-sm text-alerte-600">
      <input type="checkbox" name="remplacer" required className="mt-0.5 size-4" />
      <span>Remplacer le planning actuel : ses tâches, ses liens et son avancement seront retirés.</span>
    </label>
  );
}

export function ImporterProject({ projetId, existe }: { projetId: string; existe: boolean }) {
  return (
    <FormulaireRepliable libelle="Importer MS Project" titre="Importer un planning MS Project" action={(d) => importerPlanning(projetId, d)} variante="discret" valider="Importer">
      <div className="space-y-4">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-[var(--encre-douce)]">
          <li>Dans MS Project, ouvrez le planning puis « Fichier &gt; Enregistrer sous ».</li>
          <li>Choisissez le type « Format XML », enregistrez, et déposez ce fichier ici.</li>
        </ol>
        <Champ libelle="Fichier XML de MS Project" precision="Un fichier .mpp doit d'abord être enregistré en XML dans MS Project.">
          <input type="file" name="fichier" required accept=".xml,.mpp,text/xml,application/xml" className={`${CLASSE_CHAMP} h-auto py-2.5`} />
        </Champ>
        <Remplacer existe={existe} />
      </div>
    </FormulaireRepliable>
  );
}

export function GenererPlanning({ projetId, existe }: { projetId: string; existe: boolean }) {
  return (
    <FormulaireRepliable libelle="Partir du DQE" titre="Bâtir le planning depuis le DQE" action={(d) => genererDepuisDqe(projetId, d)} variante="discret" valider="Bâtir le planning">
      <div className="space-y-4">
        <p className="text-sm text-[var(--encre-douce)]">
          Chaque lot du DQE devient une phase, et chaque poste une tâche avec son montant. Les tâches se suivent et durent une semaine chacune : ajustez ensuite les durées et les liens.
        </p>
        <Remplacer existe={existe} />
      </div>
    </FormulaireRepliable>
  );
}

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

export function ReglerCalendrier({ projetId, debut, joursOuvres }: { projetId: string; debut: string; joursOuvres: number[] }) {
  return (
    <FormulaireRepliable libelle="Calendrier" titre="Calendrier du projet" action={(d) => reglerPlanning(projetId, d)} variante="discret">
      <div className="space-y-4">
        <Champ libelle="Début du projet" precision="Aucune tâche ne commence avant, sauf date réelle saisie.">
          <input type="date" name="debut" required defaultValue={debut} className={CLASSE_CHAMP} />
        </Champ>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Jours travaillés</legend>
          <div className="flex flex-wrap gap-2">
            {JOURS.map((j, i) => (
              <label key={j} className="flex h-10 items-center gap-2 rounded-lg border border-[var(--filet)] px-3 text-sm">
                <input type="checkbox" name="jour" value={i + 1} defaultChecked={joursOuvres.includes(i + 1)} className="size-4" />
                {j}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="text-xs text-[var(--encre-faible)]">Les jours fériés sont ceux réglés dans les Présences : ils ne comptent jamais comme jours travaillés.</p>
      </div>
    </FormulaireRepliable>
  );
}

export function FigerReference({ projetId, figee }: { projetId: string; figee: string | null }) {
  const op = useOperation();
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        disabled={op.enCours}
        onClick={async () => {
          const ok = await confirmer(figee ? "Remplacer la référence ?" : "Figer le planning de référence ?", {
            detail: figee ? `Celle du ${figee} sera perdue : les écarts repartiront des dates d'aujourd'hui.` : "Les dates actuelles deviennent la promesse à laquelle le réel se comparera.",
            action: figee ? "Remplacer" : "Figer",
          });
          if (ok) op.lancer(() => figerReference(projetId));
        }}
        className={BOUTON}
      >
        {figee ? "Refiger la référence" : "Figer la référence"}
      </button>
      <Retour resultat={op.resultat} />
    </span>
  );
}
