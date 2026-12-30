"use client";

import { useState, type ReactNode } from "react";

import { useApercu } from "@/components/ui/apercu";
import { confirmer } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import {
  annulerPermission,
  deciderPermission,
  demanderPermission,
  modifierPermission,
  ouvrirJustificatifPermission,
  supprimerPermission,
} from "@/modules/presences/actions";
import {
  GENRES_PERMISSION,
  MOTIFS_PERMISSION,
  regularisationJours,
  TRAITEMENTS_PERMISSION,
  type GenrePermission,
  type GestesPermission,
  type MotifPermission,
  type TraitementPermission,
} from "@/modules/presences/permissions";

import type { OptionSalarie } from "./formulaires";

const BOUTON = "h-9 rounded-lg px-3 text-sm font-semibold disabled:opacity-50";

function ChoixTraitement({
  name = "traitement",
  value,
  defaut,
  onChange,
}: {
  name?: string;
  value?: string;
  defaut?: TraitementPermission | null;
  onChange?: (v: TraitementPermission) => void;
}) {
  return (
    <select
      name={name}
      required
      {...(onChange ? { value, onChange: (e) => onChange(e.target.value as TraitementPermission) } : { defaultValue: defaut ?? "" })}
      className={CLASSE_CHAMP}
    >
      <option value="" disabled>
        Choisir…
      </option>
      {Object.entries(TRAITEMENTS_PERMISSION).map(([cle, l]) => (
        <option key={cle} value={cle}>
          {l}
        </option>
      ))}
    </select>
  );
}

/** Ce qu'une demande existante remet dans le formulaire de modification. */
export interface ValeursPermission {
  id: string;
  numero: string;
  statut: "demande" | "approuve" | "refuse" | "annule";
  genre: GenrePermission;
  debut: string;
  fin: string;
  heureDebut: string | null;
  heureFin: string | null;
  motif: MotifPermission;
  precision: string | null;
  traitement: TraitementPermission | null;
  aJustificatif: boolean;
}

/**
 * Champs d'une permission ou d'une absence : durée, dates ou heures, motif,
 * justificatif et, pour un responsable, traitement. Servent à la demande, à
 * la saisie d'un responsable et à la modification.
 */
function ChampsPermission({
  salaries,
  valeurs,
  aujourdhui,
  debutMin,
  avecTraitement,
}: {
  salaries?: OptionSalarie[];
  valeurs?: ValeursPermission;
  aujourdhui: string;
  debutMin?: string;
  avecTraitement: boolean;
}) {
  const [genre, setGenre] = useState<GenrePermission>(valeurs?.genre ?? "heures");
  const [motif, setMotif] = useState<MotifPermission>(valeurs?.motif ?? "medical");
  return (
    <>
      <fieldset className="mb-3 grid gap-2 sm:grid-cols-2">
        <legend className="sr-only">Durée</legend>
        {(Object.keys(GENRES_PERMISSION) as GenrePermission[]).map((g) => (
          <label
            key={g}
            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm ${
              genre === g ? "border-or bg-or-50 ring-1 ring-or" : "border-[var(--filet)] hover:bg-[var(--surface-creuse)]"
            }`}
          >
            <input type="radio" name="genre" value={g} checked={genre === g} onChange={() => setGenre(g)} className="mt-0.5 accent-marque-600" />
            <span>
              <span className="block font-semibold">{GENRES_PERMISSION[g]}</span>
              <span className="block text-xs text-[var(--encre-faible)]">
                {g === "heures" ? "Sortir quelques heures dans la journée : départ et retour." : "Ne pas venir un ou plusieurs jours entiers."}
              </span>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {salaries && (
          <Champ libelle="Collaborateur">
            <select name="employeeId" required defaultValue="" className={CLASSE_CHAMP}>
              <option value="" disabled>
                Choisir…
              </option>
              {salaries.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nom}
                </option>
              ))}
            </select>
          </Champ>
        )}
        {genre === "heures" ? (
          <>
            <Champ libelle="Jour">
              <input name="debut" type="date" required defaultValue={valeurs?.debut ?? aujourdhui} min={debutMin} className={CLASSE_CHAMP} />
            </Champ>
            <Champ libelle="Départ">
              <input name="heureDebut" type="time" required defaultValue={valeurs?.heureDebut ?? undefined} className={CLASSE_CHAMP} />
            </Champ>
            <Champ libelle="Retour">
              <input name="heureFin" type="time" required defaultValue={valeurs?.heureFin ?? undefined} className={CLASSE_CHAMP} />
            </Champ>
          </>
        ) : (
          <>
            <Champ libelle="Du">
              <input name="debut" type="date" required defaultValue={valeurs?.debut} min={debutMin} className={CLASSE_CHAMP} />
            </Champ>
            <Champ libelle="Au (inclus)">
              <input name="fin" type="date" required defaultValue={valeurs?.fin} className={CLASSE_CHAMP} />
            </Champ>
          </>
        )}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Champ libelle="Motif">
          <select name="motif" value={motif} onChange={(e) => setMotif(e.target.value as MotifPermission)} className={CLASSE_CHAMP}>
            {Object.entries(MOTIFS_PERMISSION).map(([cle, l]) => (
              <option key={cle} value={cle}>
                {l}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle={motif === "autre" ? "Précision" : "Précision (facultatif)"}>
          <input
            name="precision"
            maxLength={300}
            required={motif === "autre"}
            defaultValue={valeurs?.precision ?? undefined}
            placeholder="Clinique, mairie, école…"
            className={CLASSE_CHAMP}
          />
        </Champ>
        <Champ libelle={valeurs?.aJustificatif ? "Remplacer le justificatif (facultatif)" : "Justificatif (facultatif)"}>
          <input name="justificatif" type="file" data-televersement accept="image/*,application/pdf" className={`${CLASSE_CHAMP} py-1.5`} />
        </Champ>
        {avecTraitement && (
          <Champ libelle="Traitement">
            <ChoixTraitement defaut={valeurs?.traitement} />
          </Champ>
        )}
      </div>
    </>
  );
}

/**
 * Demande de permission (quelques heures) ou d'absence (journées) ; avec la
 * liste des collaborateurs, saisie par un responsable, accordée d'office ;
 * `accorde` faux, saisie par la réception et décidée par le responsable.
 */
export function FormulairePermission({ salaries, aujourdhui, debutMin, accorde = true }: { salaries?: OptionSalarie[]; aujourdhui: string; debutMin: string; accorde?: boolean }) {
  return (
    <FormulaireRepliable
      libelle={salaries ? "Saisir une permission" : "Demander une permission"}
      titre={salaries ? (accorde ? "Saisir une permission ou une absence (accordée d'office)" : "Saisir une demande (à décider par le responsable)") : "Demander une permission ou une absence"}
      action={demanderPermission}
    >
      <ChampsPermission salaries={salaries} aujourdhui={aujourdhui} debutMin={salaries && accorde ? undefined : debutMin} avecTraitement={Boolean(salaries) && accorde} />
      <p className="mt-2 text-xs text-[var(--encre-faible)]">
        {salaries && accorde
          ? "Accordée d'office. « Déduite des congés » retire ce temps du solde du collaborateur."
          : `Votre responsable décide, et dit comment ce temps est traité : payé, à récupérer, déduit des congés ou non payé. Une permission oubliée se régularise dans les ${regularisationJours()} jours.`}
      </p>
    </FormulaireRepliable>
  );
}

/**
 * Gestes sur une ligne : afficher la fiche, ouvrir le justificatif, accorder
 * ou refuser, modifier, annuler, supprimer. L'écran ne propose que ce que
 * `gestesPermission` permet ; chaque action le revérifie.
 */
export function ActionsPermission({
  valeurs,
  gestes,
  fiche,
  aujourdhui,
}: {
  valeurs: ValeursPermission;
  gestes: GestesPermission;
  /** Le détail de la demande, rendu par la page. */
  fiche: ReactNode;
  aujourdhui: string;
}) {
  const { id, numero } = valeurs;
  const op = useOperation();
  const [mode, setMode] = useState<"accorder" | "refuser" | null>(null);
  const [ficheOuverte, setFicheOuverte] = useState(false);
  const [traitement, setTraitement] = useState<TraitementPermission | "">("");
  const [commentaire, setCommentaire] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const apercu = useApercu();
  const fermer = () => {
    setMode(null);
    setCommentaire("");
  };
  const ouvrirJustificatif = () => {
    setErreur(null);
    apercu.ouvrir({
      titre: `Justificatif de ${numero}`,
      signer: async () => {
        const r = await ouvrirJustificatifPermission(id);
        if (r.ok) return r.url;
        setErreur(r.message);
        return null;
      },
    });
  };
  const annuler = async () => {
    if (!(await confirmer(`Annuler la demande ${numero} ? Elle reste dans l'historique, au statut « Annulée ». Déduite des congés, le temps revient au solde.`))) return;
    op.lancer(() => annulerPermission(id));
  };
  const supprimer = async () => {
    if (
      !(await confirmer(
        `Supprimer la demande ${numero} ? Elle sort des listes, du registre et des soldes ; son numéro n'est pas réattribué. Le geste est tracé et la console des données peut la restaurer.`,
      ))
    )
      return;
    op.lancer(() => supprimerPermission(id));
  };
  const lien = "text-sm hover:underline disabled:opacity-50";

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1.5">
        <button type="button" className={`${lien} text-marque-600`} onClick={() => setFicheOuverte(true)}>
          Afficher
        </button>
        {valeurs.aJustificatif && (
          <button type="button" className={`${lien} text-marque-600`} onClick={ouvrirJustificatif}>
            Justificatif
          </button>
        )}
        {gestes.decider && !mode && (
          <>
            <button type="button" disabled={op.enCours} onClick={() => setMode("accorder")} className={`${BOUTON} bg-valide-600 text-white`}>
              Accorder
            </button>
            <button type="button" disabled={op.enCours} onClick={() => setMode("refuser")} className={`${BOUTON} border border-[var(--filet)] bg-[var(--surface)] font-medium`}>
              Refuser
            </button>
          </>
        )}
        {gestes.modifier && !mode && (
          <FormulaireRepliable libelle="Modifier" titre={`Modifier la demande ${numero}`} action={modifierPermission} variante="discret">
            <input type="hidden" name="id" value={id} />
            <p className="mb-3 rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-xs text-[var(--encre-douce)]">
              {valeurs.statut === "approuve"
                ? "Permission accordée : la décision reste, le temps déduit du solde est recalculé. Le collaborateur est prévenu."
                : "Demande en attente : elle reste à décider. Le collaborateur est prévenu."}
            </p>
            {/* La clé suit les valeurs : rouvert après une modification, le formulaire repart de la demande corrigée. */}
            <ChampsPermission key={JSON.stringify(valeurs)} valeurs={valeurs} aujourdhui={aujourdhui} avecTraitement={valeurs.statut === "approuve"} />
          </FormulaireRepliable>
        )}
        {gestes.annuler && !mode && (
          <button type="button" disabled={op.enCours} onClick={annuler} className={`${lien} text-danger-600`}>
            Annuler
          </button>
        )}
        {gestes.supprimer && !mode && (
          <button type="button" disabled={op.enCours} onClick={supprimer} className={`${lien} font-semibold text-danger-600`}>
            Supprimer
          </button>
        )}
      </div>
      {mode === "accorder" && (
        <div className="flex w-full max-w-md flex-wrap justify-end gap-1.5">
          <div className="min-w-48 flex-1">
            <ChoixTraitement name="traitement-decision" value={traitement} onChange={setTraitement} />
          </div>
          <input value={commentaire} onChange={(e) => setCommentaire(e.target.value)} placeholder="Note (facultatif)" className={`${CLASSE_CHAMP} h-9 min-w-32 flex-1`} />
          <button
            type="button"
            disabled={op.enCours || !traitement}
            onClick={() => op.lancer(() => deciderPermission(id, "approuve", traitement || null, commentaire), fermer)}
            className={`${BOUTON} bg-valide-600 text-white`}
          >
            Accorder
          </button>
          <button type="button" onClick={fermer} aria-label="Fermer" className="text-sm text-[var(--encre-faible)]">
            ✕
          </button>
        </div>
      )}
      {mode === "refuser" && (
        <div className="flex w-full max-w-sm gap-1.5">
          <input value={commentaire} onChange={(e) => setCommentaire(e.target.value)} placeholder="Motif du refus" className={`${CLASSE_CHAMP} h-9`} autoFocus />
          <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => deciderPermission(id, "refuse", null, commentaire), fermer)} className={`${BOUTON} bg-danger-600 text-white`}>
            Refuser
          </button>
          <button type="button" onClick={fermer} aria-label="Fermer" className="text-sm text-[var(--encre-faible)]">
            ✕
          </button>
        </div>
      )}
      {erreur && <p className="text-xs text-danger-600">{erreur}</p>}
      <Retour resultat={op.resultat} />
      {apercu.fenetre}
      <Fenetre ouverte={ficheOuverte} titre={`Demande ${numero}`} onFermer={() => setFicheOuverte(false)}>
        <div className="px-5 py-4 text-sm">{fiche}</div>
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-[var(--filet)] bg-[var(--surface)] px-5 py-3">
          {valeurs.aJustificatif && (
            <button type="button" onClick={ouvrirJustificatif} className="h-cible rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
              Ouvrir le justificatif
            </button>
          )}
          <button type="button" onClick={() => setFicheOuverte(false)} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700">
            Fermer
          </button>
        </div>
      </Fenetre>
    </div>
  );
}
