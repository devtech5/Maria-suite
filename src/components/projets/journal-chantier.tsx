"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { FormulaireRepliable, Retour, useOperation, type Resultat } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { ajouterPhotosJournal, deciderJournal, enregistrerJournal, retirerPhotoJournal } from "@/modules/projets/journal-actions";
import type { FicheJournal } from "@/modules/projets/journal-fiche";
import { LIBELLE_METEO, METEOS, afficherQuantite, type LigneMateriel, type ModeleFiche } from "@/modules/projets/journal-regles";

import { ClimatFiche, EnTeteFiche, EquipementsFiche, PersonnelFiche, TravauxFiche, Volet, ZoneFiche, useFiche, type EtatFiche, type OuvrageChantier } from "./fiche-chantier";

const CLASSE_ZONE = `${CLASSE_CHAMP} min-h-20 py-2`;

export interface ValeursJournal {
  meteo: string | null;
  arretIntemperies: boolean;
  effectifOuvriers: number;
  effectifEncadrement: number;
  effectifSousTraitants: number;
  travauxRealises: string | null;
  avancement: number | null;
  epiConformes: boolean | null;
  securite: string | null;
  materiels: LigneMateriel[];
  incidents: string | null;
  decisions: string | null;
  observations: string | null;
}

/** Choisir le jour du journal : un sélecteur de date qui recharge la page. */
export function ChoixJour({ jour, max, chemin }: { jour: string; max: string; chemin: string }) {
  const routeur = useRouter();
  return (
    <span className="w-44">
      <input type="date" value={jour} max={max} aria-label="Jour" onChange={(e) => e.target.value && routeur.push(`${chemin}?jour=${e.target.value}`)} className={CLASSE_CHAMP} />
    </span>
  );
}

type LigneSaisie = { cle: number; sens: string; designation: string; quantite: string; unite: string; reference: string; etat: string; affectation: string; observation: string };

const LIGNE_VIDE = { designation: "", quantite: "", unite: "", reference: "", etat: "", affectation: "", observation: "" };

/** Matériaux livrés ou consommés. `details` : état, affectation et observation, colonnes de la fiche de suivi. */
function MateriauxFiche({ titre, materiels, details }: { titre: string; materiels: LigneMateriel[]; details: boolean }) {
  const [lignes, setLignes] = useState<LigneSaisie[]>(() =>
    materiels.length
      ? materiels.map((m, i) => ({ cle: i, sens: m.sens, designation: m.designation, quantite: afficherQuantite(m.quantite), unite: m.unite, reference: m.reference ?? "", etat: m.etat ?? "", affectation: m.affectation ?? "", observation: m.observation ?? "" }))
      : [{ cle: 0, sens: "livre", ...LIGNE_VIDE }],
  );
  const changer = (cle: number, champ: keyof LigneSaisie, v: string) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, [champ]: v } : l)));
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{titre}</legend>
      <div className="space-y-2">
        {lignes.map((l) => (
          <div key={l.cle} className="grid gap-2 border-b border-[var(--filet)] pb-3 sm:grid-cols-[8rem_1fr_6rem_5rem_9rem_auto]">
            <select name="materielSens" value={l.sens} onChange={(e) => changer(l.cle, "sens", e.target.value)} aria-label="Livré ou consommé" className={CLASSE_CHAMP}>
              <option value="livre">Livré</option>
              <option value="consomme">Consommé</option>
            </select>
            <input name="materielDesignation" value={l.designation} onChange={(e) => changer(l.cle, "designation", e.target.value)} placeholder="Ciment CPJ 45, fer de 10…" aria-label="Désignation" className={CLASSE_CHAMP} />
            <input name="materielQuantite" value={l.quantite} onChange={(e) => changer(l.cle, "quantite", e.target.value)} placeholder="Qté" inputMode="decimal" aria-label="Quantité" className={`${CLASSE_CHAMP} chiffres`} />
            <input name="materielUnite" value={l.unite} onChange={(e) => changer(l.cle, "unite", e.target.value)} placeholder="sacs" aria-label="Unité" className={CLASSE_CHAMP} />
            <input name="materielReference" value={l.reference} onChange={(e) => changer(l.cle, "reference", e.target.value)} placeholder="Bon de livraison" aria-label="Référence" className={CLASSE_CHAMP} />
            {details && (
              <div className="grid gap-2 sm:col-span-5 sm:grid-cols-3">
                <input name="materielEtat" value={l.etat} onChange={(e) => changer(l.cle, "etat", e.target.value)} maxLength={60} placeholder="État" aria-label="État" className={CLASSE_CHAMP} />
                <input name="materielAffectation" value={l.affectation} onChange={(e) => changer(l.cle, "affectation", e.target.value)} maxLength={120} placeholder="Affectation" aria-label="Affectation" className={CLASSE_CHAMP} />
                <input name="materielObservation" value={l.observation} onChange={(e) => changer(l.cle, "observation", e.target.value)} maxLength={200} placeholder="Observation" aria-label="Observation" className={CLASSE_CHAMP} />
              </div>
            )}
            <button type="button" onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))} className="h-cible px-2 text-sm text-[var(--encre-faible)] hover:text-danger-600" aria-label="Retirer la ligne">
              ✕
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setLignes((ls) => [...ls, { cle: Math.max(0, ...ls.map((x) => x.cle)) + 1, sens: "livre", ...LIGNE_VIDE }])}
        className="mt-2 text-sm font-semibold text-marque-600 hover:underline"
      >
        + Ajouter une ligne
      </button>
    </fieldset>
  );
}

function Zone({ nom, libelle, precision, valeur, lignes = 2, maximum = 2000 }: { nom: string; libelle: string; precision?: string; valeur: string | null; lignes?: number; maximum?: number }) {
  return (
    <Champ libelle={libelle} precision={precision}>
      <textarea name={nom} rows={lignes} maxLength={maximum} defaultValue={valeur ?? ""} className={CLASSE_ZONE} />
    </Champ>
  );
}

function Nombre({ nom, libelle, precision, valeur }: { nom: string; libelle: string; precision?: string; valeur: number | null }) {
  return (
    <Champ libelle={libelle} precision={precision}>
      <input name={nom} inputMode="numeric" defaultValue={valeur ?? ""} className={`${CLASSE_CHAMP} chiffres`} />
    </Champ>
  );
}

function Meteo({ valeurs, children }: { valeurs: ValeursJournal; children?: ReactNode }) {
  return (
    <fieldset className="grid gap-4 sm:grid-cols-3">
      <legend className="mb-2 text-sm font-semibold">Conditions climatiques</legend>
      <Champ libelle="Météo">
        <select name="meteo" defaultValue={valeurs.meteo ?? ""} className={CLASSE_CHAMP}>
          <option value="">Non renseignée</option>
          {METEOS.map((m) => (
            <option key={m} value={m}>
              {LIBELLE_METEO[m]}
            </option>
          ))}
        </select>
      </Champ>
      <label className="flex items-center gap-2 self-end pb-3 text-sm sm:col-span-2">
        <input type="checkbox" name="arretIntemperies" value="1" defaultChecked={valeurs.arretIntemperies} />
        Chantier arrêté pour intempéries
      </label>
      {children}
    </fieldset>
  );
}

/** Les rubriques de la fiche journalière de suivi des travaux, dans l'ordre du papier. */
function ChampsSuivi({ etat, valeurs, ouvrages }: { etat: EtatFiche; valeurs: ValeursJournal; ouvrages: OuvrageChantier[] }) {
  return (
    <>
      <EnTeteFiche etat={etat} modele="suivi" />
      <Meteo valeurs={valeurs} />
      <PersonnelFiche etat={etat} />
      <MateriauxFiche titre="2. Approvisionnement ou matériaux" materiels={valeurs.materiels} details />
      <EquipementsFiche etat={etat} />
      <TravauxFiche etat={etat} ouvrages={ouvrages} />
      <Zone nom="observations" libelle="4. Observations" valeur={valeurs.observations} lignes={4} />
    </>
  );
}

/** Les rubriques du journal de chantier, dans l'ordre du papier ; ce que l'application y ajoute est replié en bas. */
function ChampsJournal({ etat, valeurs, effectifPointe }: { etat: EtatFiche; valeurs: ValeursJournal; effectifPointe: number }) {
  const v = valeurs;
  return (
    <>
      <EnTeteFiche etat={etat} modele="journal" />
      <Meteo valeurs={v}>
        <ClimatFiche etat={etat} />
      </Meteo>
      <div className="grid gap-4 sm:grid-cols-2">
        <ZoneFiche etat={etat} champ="moyensMateriels" libelle="Moyens matériels" precision="Engins, outillage présents." />
        <ZoneFiche etat={etat} champ="moyensHumains" libelle="Moyens humains" precision="Équipes et fonctions présentes." />
      </div>
      <Zone nom="travauxRealises" libelle="Travaux réalisés" precision="Ouvrages, zones, niveaux : ce qui a été fait aujourd'hui." valeur={v.travauxRealises} lignes={4} maximum={4000} />
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold">Contrôles effectués</legend>
        <div className="sm:col-span-2">
          <ZoneFiche etat={etat} champ="controles" libelle="Contrôles du jour" />
        </div>
        <ZoneFiche etat={etat} champ="controleInterne" libelle="Contrôle interne" />
        <ZoneFiche etat={etat} champ="controleExterieur" libelle="Contrôle extérieur" precision="Bureau de contrôle, maître d'œuvre, bailleur." />
      </fieldset>
      <Zone nom="incidents" libelle="Incidents, arrêt de chantier" precision="Accident, casse, retard de livraison, panne d'engin." valeur={v.incidents} />
      <div className="grid gap-4 sm:grid-cols-2">
        <ZoneFiche etat={etat} champ="observationsEntreprise" libelle="Observations faites à l'entreprise" />
        <Zone nom="observations" libelle="Observations diverses" precision="Sur le déroulement des travaux." valeur={v.observations} />
      </div>
      <Volet titre="Effectifs, avancement, sécurité, livraisons, décisions" ouvert={Boolean(v.effectifOuvriers || v.effectifEncadrement || v.effectifSousTraitants || v.avancement !== null || v.epiConformes !== null || v.securite || v.materiels.length || v.decisions)}>
        <div className="grid gap-4 sm:grid-cols-4">
          <Nombre nom="effectifOuvriers" libelle="Ouvriers" precision={effectifPointe > 0 ? `${effectifPointe} intervenant(s) pointé(s) ce jour.` : undefined} valeur={v.effectifOuvriers || effectifPointe || null} />
          <Nombre nom="effectifEncadrement" libelle="Encadrement" valeur={v.effectifEncadrement || null} />
          <Nombre nom="effectifSousTraitants" libelle="Sous-traitants" valeur={v.effectifSousTraitants || null} />
          <Nombre nom="avancement" libelle="Avancement (%)" precision="Avancement global ce soir." valeur={v.avancement} />
        </div>
        <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
          <Champ libelle="EPI portés par tous">
            <select name="epiConformes" defaultValue={v.epiConformes === null ? "" : v.epiConformes ? "oui" : "non"} className={CLASSE_CHAMP}>
              <option value="">Non contrôlé</option>
              <option value="oui">Oui</option>
              <option value="non">Non</option>
            </select>
          </Champ>
          <Zone nom="securite" libelle="Observations sécurité" precision="Casques, chaussures, harnais, balisage, accès." valeur={v.securite} />
        </div>
        <MateriauxFiche titre="Matériel et matériaux livrés ou consommés" materiels={v.materiels} details={false} />
        <Zone nom="decisions" libelle="Décisions" precision="Prises sur place, et par qui." valeur={v.decisions} />
      </Volet>
    </>
  );
}

/** La fiche du jour, en saisie : on l'enregistre en cours de journée, on la soumet le soir. */
export function FormulaireJournal({
  modele,
  projetId,
  jour,
  valeurs,
  fiche,
  ouvrages,
  effectifPointe,
}: {
  modele: ModeleFiche;
  projetId: string;
  jour: string;
  valeurs: ValeursJournal;
  fiche: FicheJournal;
  ouvrages: OuvrageChantier[];
  effectifPointe: number;
}) {
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [enCours, demarrer] = useTransition();
  const routeur = useRouter();
  const etat = useFiche(fiche);

  // `onSubmit` et non `action` : React vide un formulaire après son action, et un refus du serveur effacerait la saisie.
  const envoyer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const d = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    setResultat(null);
    demarrer(async () => {
      const r = await enregistrerJournal(projetId, jour, d);
      setResultat(r);
      if (r.ok) routeur.refresh();
    });
  };

  return (
    <form onSubmit={envoyer} className="space-y-6 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4">
      <input type="hidden" name="fiche" value={etat.json} />
      <input type="hidden" name="modele" value={modele} />
      {modele === "suivi" ? <ChampsSuivi etat={etat} valeurs={valeurs} ouvrages={ouvrages} /> : <ChampsJournal etat={etat} valeurs={valeurs} effectifPointe={effectifPointe} />}

      <Retour resultat={resultat} />
      <div className="flex flex-wrap justify-end gap-2">
        <button type="submit" name="soumettre" value="0" disabled={enCours} className="h-cible rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50">
          Enregistrer
        </button>
        <button type="submit" name="soumettre" value="1" disabled={enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50">
          Soumettre au conducteur de travaux
        </button>
      </div>
    </form>
  );
}

/** Valider la page, ou la renvoyer avec ce qu'il faut reprendre. */
export function DecisionJournal({ projetId, journalId }: { projetId: string; journalId: string }) {
  const { resultat, enCours, lancer } = useOperation();
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={enCours}
          onClick={async () => {
            const motif = await saisir({ titre: "Renvoyer la fiche", libelle: "Ce qu'il faut reprendre", minimum: 3, maximum: 1000, action: "Renvoyer" });
            if (motif) lancer(() => deciderJournal(projetId, journalId, "a_reprendre", motif));
          }}
          className="h-cible rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50"
        >
          Renvoyer
        </button>
        <button
          type="button"
          disabled={enCours}
          onClick={async () => {
            if (await confirmer("Valider cette fiche ? Elle ne se modifiera plus.")) lancer(() => deciderJournal(projetId, journalId, "valide", ""));
          }}
          className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50"
        >
          Valider la fiche
        </button>
      </div>
      <Retour resultat={resultat} />
    </div>
  );
}

export function AjoutPhotosJournal({ projetId, jour }: { projetId: string; jour: string }) {
  return (
    <FormulaireRepliable libelle="+ Photos" titre="Photos du jour" action={(d) => ajouterPhotosJournal(projetId, jour, d)} variante="discret">
      <div className="space-y-4">
        <label className="block text-sm">
          <span className="font-medium">Photos</span>
          <input name="photo" type="file" data-televersement accept="image/jpeg,image/png,image/webp,image/heic" capture="environment" multiple required className="mt-2 block w-full text-sm" />
        </label>
        <Champ libelle="Légende" precision="Facultatif : zone, ouvrage.">
          <input name="legende" maxLength={200} className={CLASSE_CHAMP} />
        </Champ>
      </div>
    </FormulaireRepliable>
  );
}

export function RetraitPhotoJournal({ projetId, photoId }: { projetId: string; photoId: string }) {
  const { enCours, lancer } = useOperation();
  return (
    <button
      type="button"
      disabled={enCours}
      onClick={async () => {
        if (await confirmer("Retirer cette photo du journal ?")) lancer(() => retirerPhotoJournal(projetId, photoId));
      }}
      className="text-xs text-[var(--encre-faible)] hover:text-danger-600"
    >
      Retirer
    </button>
  );
}
