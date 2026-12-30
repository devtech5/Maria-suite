"use client";

import { useState } from "react";

import { Geste } from "@/components/crm/gestes";
import { confirmer } from "@/components/ui/dialogues";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { clavierMontant, montantEnSaisie } from "@/lib/saisie-montant";
import {
  accepterPassation,
  cloreParcours,
  cocherEtape,
  convertirRepere,
  ecarterRepere,
  enregistrerRapport,
  fixerObjectifs,
  marquerVu,
  modifierRepere,
  noterActivite,
  ouvrirParcours,
  qualifierRepere,
  renvoyerPassation,
  repererChantier,
  rouvrirRepere,
  transmettrePassation,
  transmettreRapport,
} from "@/modules/activite-commerciale/actions";
import {
  CLES_OBJECTIF,
  LIBELLE_OBJECTIF,
  LIBELLE_SOURCE,
  LIBELLE_STADE,
  PIECES_PASSATION,
  SOURCES_REPERAGE,
  STADES_CHANTIER,
  type Objectifs,
  type PiecePassation,
  type StatutReperage,
} from "@/modules/activite-commerciale/regles";
import type { ChantierRepere } from "@/modules/activite-commerciale/schema";
import { LIBELLE_CANAL, type Canal } from "@/modules/prospection/regles";
import { METIERS_BTP } from "@/modules/tiers/informations";
import { nomDevise } from "@/lib/reglages";

const ZONE = `${CLASSE_CHAMP} h-auto! py-2`;
const LIEN = "text-xs font-semibold text-marque-600 hover:underline disabled:opacity-50";

interface Option {
  id: string;
  nom: string;
}

// ------------------------------------------------------------------- journal

const TYPES: readonly Canal[] = ["visite_chantier", "rendez_vous", "appel", "visite", "demonstration", "salon", "whatsapp", "email"];

/** Noter ce qui vient d'être fait, ou prévoir : la visite se saisit sur le chantier, au téléphone. */
export function NoterActivite({ aujourdhui, clients, chantiers, reperes }: { aujourdhui: string; clients: Option[]; chantiers: Option[]; reperes: Option[] }) {
  const [canal, setCanal] = useState<Canal>("visite_chantier");
  const [jour, setJour] = useState(aujourdhui);
  const aVenir = jour > aujourdhui;
  return (
    <FormulaireRepliable libelle="Noter une activité" titre="Noter une activité" action={noterActivite} presentation="ample">
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Type d'activité">
          <select name="canal" value={canal} onChange={(e) => setCanal(e.target.value as Canal)} className={CLASSE_CHAMP}>
            {TYPES.map((c) => (
              <option key={c} value={c}>
                {LIBELLE_CANAL[c]}
              </option>
            ))}
          </select>
        </Champ>
        <div className="grid grid-cols-2 gap-3">
          <Champ libelle="Date">
            <input name="jour" type="date" required value={jour} onChange={(e) => setJour(e.target.value)} className={CLASSE_CHAMP} />
          </Champ>
          <Champ libelle="Heure">
            <input name="heure" type="time" className={CLASSE_CHAMP} />
          </Champ>
        </div>
        <Champ libelle="Chantier" precision={canal === "visite_chantier" ? "Un chantier nouveau ? Repérez-le d'abord dans « Veille chantiers »." : "Facultatif."}>
          <select name="chantier" required={canal === "visite_chantier"} defaultValue="" className={CLASSE_CHAMP}>
            <option value="">{canal === "visite_chantier" ? "Choisir…" : "Aucun"}</option>
            {reperes.length > 0 && (
              <optgroup label="Chantiers repérés">
                {reperes.map((r) => (
                  <option key={r.id} value={`r:${r.id}`}>
                    {r.nom}
                  </option>
                ))}
              </optgroup>
            )}
            {chantiers.length > 0 && (
              <optgroup label="Nos chantiers">
                {chantiers.map((p) => (
                  <option key={p.id} value={`p:${p.id}`}>
                    {p.nom}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </Champ>
        <Champ libelle="Client au fichier" precision="Facultatif : l'activité s'inscrit aussi sur sa fiche.">
          <select name="tiersId" defaultValue="" className={CLASSE_CHAMP}>
            <option value="">Aucun</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Personne rencontrée">
          <input name="interlocuteur" maxLength={160} placeholder="Nom, société, fonction" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Son métier" precision="Architecte, bureau d'études, économiste : compte comme prescripteur.">
          <select name="metier" defaultValue="" className={CLASSE_CHAMP}>
            <option value="">Non précisé</option>
            {METIERS_BTP.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </Champ>
        <div className="sm:col-span-2">
          <Champ libelle="Objet">
            <input name="objet" required maxLength={300} placeholder="Prise de contact, relevé technique, soutenance de l'offre…" className={CLASSE_CHAMP} />
          </Champ>
        </div>
        <div className="sm:col-span-2">
          {aVenir ? (
            <p className="rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-sm">Date à venir : l&apos;activité sera prévue, et rappelée dans la cloche le jour venu.</p>
          ) : (
            <Champ libelle="Compte rendu" precision={jour === aujourdhui ? "Vide : l'activité reste à faire aujourd'hui." : undefined}>
              <textarea name="compteRendu" rows={4} required={jour < aujourdhui} placeholder="Ce qui a été vu, dit et convenu ; la prochaine étape." className={ZONE} />
            </Champ>
          )}
        </div>
      </div>
    </FormulaireRepliable>
  );
}

export function FixerObjectifs({ commercialId, nom, lundi, objectifs }: { commercialId: string; nom: string; lundi: string; objectifs: Objectifs }) {
  return (
    <FormulaireRepliable libelle="Fixer les objectifs" titre={`Objectifs hebdomadaires de ${nom}`} action={(d) => fixerObjectifs(commercialId, lundi, d)}>
      <p className="mb-3 text-sm text-[var(--encre-douce)]">Valables à partir de la semaine du {fmtDateIso(lundi)}, jusqu&apos;à ce que vous les changiez. Les semaines passées ne bougent pas.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {CLES_OBJECTIF.map((cle) => (
          <Champ key={cle} libelle={LIBELLE_OBJECTIF[cle]}>
            <input name={cle} inputMode="numeric" required pattern="[0-9]{1,3}" defaultValue={objectifs[cle]} className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
        ))}
      </div>
    </FormulaireRepliable>
  );
}

// -------------------------------------------------------------------- veille

function ChampsRepere({ aujourdhui, commerciaux, valeurs }: { aujourdhui: string; commerciaux: Option[] | null; valeurs?: ChantierRepere }) {
  const [source, setSource] = useState(valeurs?.source ?? "tournee");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Champ libelle="Chantier">
          <input name="intitule" required minLength={3} maxLength={200} defaultValue={valeurs?.intitule} placeholder="Immeuble R+4 à usage d'habitation" className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <Champ libelle="D'où vient l'information">
        <select name="source" value={source} onChange={(e) => setSource(e.target.value as typeof source)} className={CLASSE_CHAMP}>
          {SOURCES_REPERAGE.map((s) => (
            <option key={s} value={s}>
              {LIBELLE_SOURCE[s]}
            </option>
          ))}
        </select>
      </Champ>
      <Champ libelle={source === "permis_construire" ? "N° du permis" : source === "appel_offres" ? "Référence de l'avis" : "Référence"} precision="Facultatif.">
        <input name="reference" maxLength={120} defaultValue={valeurs?.reference ?? ""} className={CLASSE_CHAMP} />
      </Champ>
      <Champ libelle="Lieu">
        <input name="lieu" maxLength={200} defaultValue={valeurs?.lieu ?? ""} placeholder="Commune, quartier, repère" className={CLASSE_CHAMP} />
      </Champ>
      <Champ libelle="Stade">
        <select name="stade" defaultValue={valeurs?.stade ?? "etude"} className={CLASSE_CHAMP}>
          {STADES_CHANTIER.map((s) => (
            <option key={s} value={s}>
              {LIBELLE_STADE[s]}
            </option>
          ))}
        </select>
      </Champ>
      <Champ libelle="Maître d'ouvrage" precision="Celui qui fait construire.">
        <input name="maitreOuvrage" maxLength={160} defaultValue={valeurs?.maitreOuvrage ?? ""} className={CLASSE_CHAMP} />
      </Champ>
      <Champ libelle="Son téléphone">
        <input name="telephone" type="tel" maxLength={40} defaultValue={valeurs?.telephone ?? ""} className={CLASSE_CHAMP} />
      </Champ>
      <Champ libelle="Architecte ou bureau d'études">
        <input name="prescripteur" maxLength={160} defaultValue={valeurs?.prescripteur ?? ""} className={CLASSE_CHAMP} />
      </Champ>
      <Champ libelle="Montant estimé" precision={`En ${nomDevise()}. Facultatif.`}>
        <input name="montantEstime" inputMode={clavierMontant()} defaultValue={valeurs?.montantEstime ? montantEnSaisie(valeurs.montantEstime) : ""} className={`${CLASSE_CHAMP} chiffres`} />
      </Champ>
      <Champ libelle="Repéré le">
        <input name="repereLe" type="date" required max={aujourdhui} defaultValue={valeurs?.repereLe ?? aujourdhui} className={CLASSE_CHAMP} />
      </Champ>
      <Champ libelle="Date limite de remise de l'offre" precision="Facultatif.">
        <input name="dateLimite" type="date" defaultValue={valeurs?.dateLimite ?? ""} className={CLASSE_CHAMP} />
      </Champ>
      {commerciaux && (
        <Champ libelle="Commercial">
          <select name="commercialId" defaultValue={valeurs?.commercialId ?? ""} className={CLASSE_CHAMP}>
            <option value="">Non attribué</option>
            {commerciaux.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </Champ>
      )}
      <div className="sm:col-span-2">
        <Champ libelle="Notes">
          <textarea name="notes" rows={3} defaultValue={valeurs?.notes ?? ""} className={ZONE} />
        </Champ>
      </div>
    </div>
  );
}

export function RepererChantier({ aujourdhui, commerciaux }: { aujourdhui: string; commerciaux: Option[] | null }) {
  return (
    <FormulaireRepliable libelle="Repérer un chantier" titre="Repérer un chantier" action={repererChantier} presentation="ample">
      <ChampsRepere aujourdhui={aujourdhui} commerciaux={commerciaux} />
    </FormulaireRepliable>
  );
}

export function GestesRepere({ repere, aujourdhui, commerciaux, clients, creerClient }: { repere: ChantierRepere; aujourdhui: string; commerciaux: Option[] | null; clients: Option[]; creerClient: boolean }) {
  const op = useOperation();
  const statut: StatutReperage = repere.statut;
  if (statut === "converti") return null;
  if (statut === "ecarte") {
    return (
      <>
        <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => rouvrirRepere(repere.id))} className={LIEN}>
          Rouvrir
        </button>
        {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
      </>
    );
  }
  return (
    <>
      <Geste libelle="Créer l'affaire" titre={`Créer l'affaire : ${repere.intitule}`} bouton="Créer l'affaire" action={(d) => convertirRepere(repere.id, d)}>
        <p className="text-sm text-[var(--encre-douce)]">Le chantier rejoint le pipeline des affaires, en découverte, avec son montant et ses notes.</p>
        <Champ libelle="Client">
          <select name="tiersId" defaultValue="" required={!creerClient || !repere.maitreOuvrage} className={CLASSE_CHAMP}>
            <option value="">{creerClient && repere.maitreOuvrage ? `Nouvelle fiche : ${repere.maitreOuvrage}` : "Choisir…"}</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </Champ>
      </Geste>
      {statut === "a_qualifier" && (
        <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => qualifierRepere(repere.id))} className="h-9 rounded-lg border border-[var(--filet)] px-3 text-xs font-semibold hover:bg-[var(--surface-creuse)]">
          Marquer qualifié
        </button>
      )}
      <Geste libelle="Modifier" titre={`Modifier ${repere.numero}`} bouton="Enregistrer" action={(d) => modifierRepere(repere.id, d)}>
        <ChampsRepere aujourdhui={aujourdhui} commerciaux={commerciaux} valeurs={repere} />
      </Geste>
      <Geste libelle="Écarter" titre={`Écarter ${repere.intitule}`} bouton="Écarter" action={(d) => ecarterRepere(repere.id, d)}>
        <Champ libelle="Pourquoi">
          <input name="motif" required maxLength={500} placeholder="Hors zone, déjà attribué, délai passé…" className={CLASSE_CHAMP} />
        </Champ>
      </Geste>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </>
  );
}

// ------------------------------------------------------------------- rapport

export function SaisieRapport({ lundi, valeurs, transmis }: { lundi: string; valeurs: { faitsMarquants: string | null; difficultes: string | null; semaineProchaine: string | null }; transmis: boolean }) {
  const op = useOperation();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        const brouillon = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "brouillon";
        op.lancer(() => (brouillon ? enregistrerRapport(lundi, d) : transmettreRapport(lundi, d)));
      }}
      className="space-y-4"
    >
      <Champ libelle="Faits marquants" precision="Signatures, rendez-vous importants, chantiers détectés.">
        <textarea name="faitsMarquants" rows={4} maxLength={4000} defaultValue={valeurs.faitsMarquants ?? ""} className={ZONE} />
      </Champ>
      <Champ libelle="Difficultés, besoins d'appui" precision="Facultatif.">
        <textarea name="difficultes" rows={3} maxLength={4000} defaultValue={valeurs.difficultes ?? ""} className={ZONE} />
      </Champ>
      <Champ libelle="Semaine prochaine" precision="Tournées, rendez-vous fixés, offres à remettre.">
        <textarea name="semaineProchaine" rows={3} maxLength={4000} defaultValue={valeurs.semaineProchaine ?? ""} className={ZONE} />
      </Champ>
      <Retour resultat={op.resultat} />
      <div className="actions-ligne flex flex-wrap justify-end gap-2">
        {!transmis && (
          <button type="submit" value="brouillon" disabled={op.enCours} className="h-cible rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50">
            Enregistrer le brouillon
          </button>
        )}
        <button type="submit" value="transmettre" disabled={op.enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
          {transmis ? "Corriger et transmettre de nouveau" : "Transmettre à la Gérance"}
        </button>
      </div>
    </form>
  );
}

export function ViserRapport({ id }: { id: string }) {
  return (
    <FormulaireRepliable libelle="Marquer vu" titre="Marquer le rapport vu" action={(d) => marquerVu(id, d)} valider="Marquer vu">
      <Champ libelle="Votre mot au commercial" precision="Facultatif. Le rapport ne se modifie plus ensuite.">
        <textarea name="commentaire" rows={4} maxLength={2000} className={ZONE} />
      </Champ>
    </FormulaireRepliable>
  );
}

// --------------------------------------------------------------- intégration

export function OuvrirParcours({ commerciaux, aujourdhui }: { commerciaux: Option[]; aujourdhui: string }) {
  return (
    <FormulaireRepliable libelle="Ouvrir un parcours" titre="Intégration d'un commercial" action={ouvrirParcours} valider="Ouvrir le parcours">
      <div className="space-y-4">
        <Champ libelle="Commercial">
          <select name="commercialId" required defaultValue="" className={CLASSE_CHAMP}>
            <option value="">Choisir…</option>
            {commerciaux.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Premier jour">
          <input name="debut" type="date" required defaultValue={aujourdhui} className={CLASSE_CHAMP} />
        </Champ>
      </div>
    </FormulaireRepliable>
  );
}

export function CaseEtape({ id, rang, libelle, fait, precision, modifiable, retard }: { id: string; rang: number; libelle: string; fait: boolean; precision: string | null; modifiable: boolean; retard: boolean }) {
  const op = useOperation();
  return (
    <li>
      <label className={`flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm ${modifiable ? "cursor-pointer hover:bg-[var(--surface-creuse)]" : ""}`}>
        <input type="checkbox" checked={fait} disabled={!modifiable || op.enCours} onChange={(e) => op.lancer(() => cocherEtape(id, rang, e.target.checked))} className="mt-0.5 size-4 shrink-0 accent-marque-600" />
        <span>
          <span className={fait ? "text-[var(--encre-douce)]" : ""}>{libelle}</span>
          {precision && <span className={`block text-xs ${retard ? "text-danger-600" : "text-[var(--encre-faible)]"}`}>{precision}</span>}
        </span>
      </label>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </li>
  );
}

export function CloreParcours({ id }: { id: string }) {
  return (
    <FormulaireRepliable libelle="Clore avec un bilan" titre="Bilan de l'intégration" action={(d) => cloreParcours(id, d)} variante="discret" valider="Clore le parcours">
      <Champ libelle="Bilan" precision="Le commercial le reçoit.">
        <textarea name="bilan" required rows={5} maxLength={4000} placeholder="Ce qui est acquis, ce qui reste à travailler, la décision." className={ZONE} />
      </Champ>
    </FormulaireRepliable>
  );
}

// ---------------------------------------------------------------- passations

export interface ValeursPassation {
  projetId: string | null;
  destinataireUserId: string;
  perimetre: string;
  delais: string | null;
  debutPrevu: string | null;
  finPrevue: string | null;
  vigilance: string | null;
  contactClient: string | null;
  pieces: PiecePassation[];
}

export function PasserAuxTravaux({ affaire, conducteurs, chantiers, valeurs }: { affaire: { id: string; titre: string }; conducteurs: { userId: string; nom: string }[]; chantiers: Option[]; valeurs?: ValeursPassation }) {
  return (
    <FormulaireRepliable
      libelle={valeurs ? "Compléter et renvoyer" : "Passer aux travaux"}
      titre={`Passation : ${affaire.titre}`}
      action={(d) => transmettrePassation(affaire.id, d)}
      presentation="ample"
      variante="discret"
      valider="Transmettre aux travaux"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Conducteur des travaux">
          <select name="destinataireUserId" required defaultValue={valeurs?.destinataireUserId ?? ""} className={CLASSE_CHAMP}>
            <option value="">Choisir…</option>
            {conducteurs.map((c) => (
              <option key={c.userId} value={c.userId}>
                {c.nom}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Chantier" precision="Vide : il s'ouvre à l'acceptation.">
          <select name="projetId" defaultValue={valeurs?.projetId ?? ""} className={CLASSE_CHAMP}>
            <option value="">Nouveau chantier</option>
            {chantiers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom}
              </option>
            ))}
          </select>
        </Champ>
        <div className="sm:col-span-2">
          <Champ libelle="Travaux vendus">
            <textarea name="perimetre" required rows={4} maxLength={4000} defaultValue={valeurs?.perimetre} placeholder="Ce qui est compris, et ce qui ne l'est pas." className={ZONE} />
          </Champ>
        </div>
        <Champ libelle="Début prévu">
          <input name="debutPrevu" type="date" defaultValue={valeurs?.debutPrevu ?? ""} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Fin prévue">
          <input name="finPrevue" type="date" defaultValue={valeurs?.finPrevue ?? ""} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Délais et pénalités promis">
          <textarea name="delais" rows={2} maxLength={1000} defaultValue={valeurs?.delais ?? ""} className={ZONE} />
        </Champ>
        <Champ libelle="Contact chez le client">
          <input name="contactClient" maxLength={200} defaultValue={valeurs?.contactClient ?? ""} placeholder="Nom, fonction, téléphone" className={CLASSE_CHAMP} />
        </Champ>
        <div className="sm:col-span-2">
          <Champ libelle="Points de vigilance">
            <textarea name="vigilance" rows={3} maxLength={2000} defaultValue={valeurs?.vigilance ?? ""} placeholder="Accès, voisinage, exigences du client, risques vus à la visite." className={ZONE} />
          </Champ>
        </div>
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-sm font-medium">Pièces remises</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {PIECES_PASSATION.map((p, i) => (
              <label key={p} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name={`piece_${i}`} defaultChecked={valeurs?.pieces.some((x) => x.libelle === p && x.fournie)} className="size-4 accent-marque-600" />
                {p}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </FormulaireRepliable>
  );
}

export function RepondrePassation({ id, manquantes }: { id: string; manquantes: string[] }) {
  const op = useOperation();
  return (
    <>
      <button
        type="button"
        disabled={op.enCours}
        onClick={async () => {
          if (manquantes.length > 0 && !(await confirmer(`Il manque : ${manquantes.join(", ")}. Accepter quand même ?`))) return;
          op.lancer(() => accepterPassation(id));
        }}
        className="h-9 rounded-lg bg-marque-600 px-3 text-xs font-semibold text-white hover:bg-marque-700 disabled:opacity-50"
      >
        Accepter et ouvrir le chantier
      </button>
      <Geste libelle="Demander un complément" titre="Ce qui manque au dossier" bouton="Renvoyer au commercial" action={(d) => renvoyerPassation(id, d)}>
        <Champ libelle="Ce qui manque">
          <textarea name="motif" required rows={3} maxLength={1000} className={ZONE} />
        </Champ>
      </Geste>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </>
  );
}
