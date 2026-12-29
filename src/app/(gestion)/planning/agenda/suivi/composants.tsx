"use client";

import { useState } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP, CLASSE_CHAMP_COMPACT, Pastille } from "@/components/ui/primitives";
import { changerStatutSuivi, enregistrerSuivi, relancerSuivi, supprimerSuivi } from "@/modules/planning/suivi-actions";
import { libelleAuPlan, RUBRIQUES, STATUTS_SUIVI, type Rubrique, type StatutSuivi, type VueSuivi } from "@/modules/planning/suivi-regles";
import { LIBELLE_PRIORITE, type Priorite } from "@/modules/taches/calcul";

export interface LigneAffichee {
  id: string;
  version: number;
  libelle: string;
  jour: string;
  decision: boolean;
  rubrique: Rubrique | null;
  evenementId: string | null;
  responsableUserId: string | null;
  responsableNom: string | null;
  responsable: string | null;
  echeance: string | null;
  priorite: Priorite;
  resultatAttendu: string | null;
  observation: string | null;
  statut: StatutSuivi;
  tache: string | null;
  relancee: string | null;
  retard: boolean;
  reprise: boolean;
}

export interface SaisieSuiviEcran {
  membres: { userId: string; nom: string }[];
  reunions: { id: string; titre: string }[];
  jour: string;
}

const SECONDAIRE = "h-cible rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";
const LIEN = "h-9 rounded-lg px-2 text-sm font-medium text-marque-600 hover:bg-[var(--surface-creuse)] disabled:opacity-50";
const jourCourt = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}`;

export function CarteSuivi({ ligne: l, auPlan, saisie }: { ligne: LigneAffichee; auPlan: boolean; saisie: SaisieSuiviEcran }) {
  const [edition, setEdition] = useState(false);
  const { resultat, enCours, lancer } = useOperation();
  const ouverte = l.statut !== "realisee";
  return (
    <li className={`rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3 py-2.5 ${l.retard ? "border-l-4 border-l-danger-500" : ""}`}>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <p className={`text-sm font-semibold ${ouverte ? "" : "text-[var(--encre-douce)] line-through"}`}>{l.libelle}</p>
          <p className="mt-0.5 text-xs text-[var(--encre-douce)]">
            {[l.responsable ?? "Responsable à désigner", l.echeance ? `échéance ${jourCourt(l.echeance)}` : "sans échéance", l.tache, l.relancee && `relancé le ${jourCourt(l.relancee)}`].filter(Boolean).join(" · ")}
          </p>
          {l.resultatAttendu && <p className="mt-0.5 text-xs">Attendu : {l.resultatAttendu}</p>}
          {l.observation && <p className="mt-0.5 text-xs italic">{l.observation}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {l.retard && <Pastille ton="danger">En retard</Pastille>}
          {l.reprise && ouverte && <Pastille ton="alerte">Reprise du {jourCourt(l.jour)}</Pastille>}
          {(l.priorite === "haute" || l.priorite === "urgente") && <Pastille ton={l.priorite === "urgente" ? "danger" : "alerte"}>{LIBELLE_PRIORITE[l.priorite]}</Pastille>}
          <select value={l.statut} disabled={enCours} onChange={(e) => lancer(() => changerStatutSuivi(l.id, l.version, e.target.value))} aria-label={`Statut de ${l.libelle}`} className={CLASSE_CHAMP_COMPACT}>
            {(Object.keys(STATUTS_SUIVI) as StatutSuivi[]).map((s) => (
              <option key={s} value={s}>
                {auPlan ? libelleAuPlan(s) : STATUTS_SUIVI[s].libelle}
              </option>
            ))}
          </select>
          {ouverte && l.responsableUserId && (
            <button type="button" disabled={enCours} onClick={() => lancer(() => relancerSuivi(l.id, l.version))} className={LIEN}>
              Relancer
            </button>
          )}
          <button type="button" onClick={() => setEdition(true)} className={LIEN}>
            Modifier
          </button>
        </div>
      </div>
      <Retour resultat={resultat} />
      {edition && <Formulaire ligne={l} saisie={saisie} defaut={{}} fermer={() => setEdition(false)} />}
    </li>
  );
}

export function NouvelleLigne({ saisie, vue, rubrique, evenementId, jour, principal = false }: { saisie: SaisieSuiviEcran; vue: VueSuivi; rubrique?: Rubrique; evenementId?: string; jour?: string; principal?: boolean }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOuvert(true)} aria-label={rubrique ? `Ajouter : ${RUBRIQUES[rubrique]}` : undefined} className={principal ? "h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700" : LIEN}>
        {principal ? "Décision ou action" : evenementId ? "Noter une décision" : "Ajouter"}
      </button>
      {ouvert && <Formulaire ligne={null} saisie={saisie} defaut={{ rubrique: rubrique ?? null, evenementId: evenementId ?? null, decision: vue !== "plan", jour }} fermer={() => setOuvert(false)} />}
    </>
  );
}

function Formulaire({ ligne: l, saisie, defaut, fermer }: { ligne: LigneAffichee | null; saisie: SaisieSuiviEcran; defaut: { rubrique?: Rubrique | null; evenementId?: string | null; decision?: boolean; jour?: string }; fermer: () => void }) {
  const [responsable, setResponsable] = useState(l?.responsableUserId ?? "");
  const [modifie, setModifie] = useState(false);
  const { resultat, enCours, lancer } = useOperation();
  const evenement = l?.evenementId ?? defaut.evenementId ?? "";
  return (
    <Fenetre ouverte titre={l ? "Modifier la ligne" : "Décision ou action"} large retenir={modifie} onFermer={fermer}>
      <form
        onInput={() => setModifie(true)}
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          lancer(() => enregistrerSuivi(d), fermer);
        }}
        className="flex flex-1 flex-col text-left"
      >
        {l && <input type="hidden" name="id" value={l.id} />}
        {l && <input type="hidden" name="version" value={l.version} />}
        <div className="grid flex-1 gap-4 px-5 py-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Champ libelle="Décision, instruction ou action">
              <textarea name="libelle" required minLength={3} maxLength={300} rows={2} defaultValue={l?.libelle} className={`${CLASSE_CHAMP} h-auto py-2`} />
            </Champ>
          </div>
          <Champ libelle="Responsable">
            <select name="responsableUserId" value={responsable} onChange={(e) => setResponsable(e.target.value)} className={CLASSE_CHAMP}>
              <option value="">Autre, ou à désigner</option>
              {saisie.membres.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.nom}
                </option>
              ))}
            </select>
          </Champ>
          {responsable ? (
            <Champ libelle="Échéance">
              <input type="date" name="echeance" defaultValue={l?.echeance ?? ""} className={CLASSE_CHAMP} />
            </Champ>
          ) : (
            <Champ libelle="Nom du responsable extérieur">
              <input name="responsableNom" maxLength={120} defaultValue={l?.responsableNom ?? ""} placeholder="Facultatif" className={CLASSE_CHAMP} />
            </Champ>
          )}
          {!responsable && (
            <Champ libelle="Échéance">
              <input type="date" name="echeance" defaultValue={l?.echeance ?? ""} className={CLASSE_CHAMP} />
            </Champ>
          )}
          <Champ libelle="Priorité">
            <select name="priorite" defaultValue={l?.priorite ?? "normale"} className={CLASSE_CHAMP}>
              {(["urgente", "haute", "normale", "basse"] as const).map((x) => (
                <option key={x} value={x}>
                  {LIBELLE_PRIORITE[x]}
                </option>
              ))}
            </select>
          </Champ>
          <Champ libelle="Plan d'action">
            <select name="rubrique" defaultValue={l ? (l.rubrique ?? "") : (defaut.rubrique ?? "")} className={CLASSE_CHAMP}>
              <option value="">Hors du plan d&apos;action</option>
              {(Object.keys(RUBRIQUES) as Rubrique[]).map((r) => (
                <option key={r} value={r}>
                  {RUBRIQUES[r]}
                </option>
              ))}
            </select>
          </Champ>
          <Champ libelle="Date">
            <input type="date" name="jour" required defaultValue={l?.jour ?? defaut.jour ?? saisie.jour} className={CLASSE_CHAMP} />
          </Champ>
          <div className="sm:col-span-2">
            <Champ libelle="Résultat attendu">
              <input name="resultatAttendu" maxLength={500} defaultValue={l?.resultatAttendu ?? ""} placeholder="Facultatif" className={CLASSE_CHAMP} />
            </Champ>
          </div>
          <div className="sm:col-span-2">
            <Champ libelle="Relance ou observation">
              <input name="observation" maxLength={1000} defaultValue={l?.observation ?? ""} placeholder="Facultatif" className={CLASSE_CHAMP} />
            </Champ>
          </div>
          <Champ libelle="Prise pendant">
            <select name="evenementId" defaultValue={evenement} className={CLASSE_CHAMP}>
              <option value="">Aucune réunion</option>
              {evenement && !saisie.reunions.some((r) => r.id === evenement) && <option value={evenement}>Réunion d&apos;une autre semaine</option>}
              {saisie.reunions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.titre}
                </option>
              ))}
            </select>
          </Champ>
          <div className="flex flex-col justify-end gap-2 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="decision" defaultChecked={l ? l.decision : defaut.decision} className="size-4" /> Inscrire au tableau des décisions
            </label>
            {l?.tache ? (
              <p className="text-xs text-[var(--encre-faible)]">Confiée en tâche {l.tache}.</p>
            ) : (
              responsable && (
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="tache" defaultChecked={!l} className="size-4" /> La confier en tâche au responsable
                </label>
              )
            )}
          </div>
          <div className="sm:col-span-2">
            <Retour resultat={resultat} />
          </div>
        </div>
        <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-[var(--filet)] bg-[var(--surface)] px-5 py-3">
          {l && (
            <button
              type="button"
              disabled={enCours}
              onClick={async () => (await confirmer("Supprimer cette ligne ? La tâche déjà confiée, s'il y en a une, reste.", { action: "Supprimer" })) && lancer(() => supprimerSuivi(l.id, l.version), fermer)}
              className="mr-auto h-cible rounded-lg px-3 text-sm font-medium text-danger-600 hover:bg-danger-50"
            >
              Supprimer
            </button>
          )}
          <button type="button" onClick={fermer} className={SECONDAIRE}>
            Fermer
          </button>
          <button type="submit" disabled={enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
            {enCours ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </form>
    </Fenetre>
  );
}
