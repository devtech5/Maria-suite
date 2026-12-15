"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { FormulaireRepliable, Retour, useOperation, type Resultat } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { ajouterPhotosJournal, deciderJournal, enregistrerJournal, retirerPhotoJournal } from "@/modules/projets/journal-actions";
import { LIBELLE_METEO, METEOS, afficherQuantite, type LigneMateriel } from "@/modules/projets/journal-regles";

const CLASSE_ZONE = `${CLASSE_CHAMP} h-auto py-2`;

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
    <input
      type="date"
      value={jour}
      max={max}
      aria-label="Jour"
      onChange={(e) => e.target.value && routeur.push(`${chemin}?jour=${e.target.value}`)}
      className={`${CLASSE_CHAMP} w-auto`}
    />
  );
}

type LigneSaisie = { cle: number; sens: string; designation: string; quantite: string; unite: string; reference: string };

/** La page du jour, en saisie : on l'enregistre en cours de journée, on la soumet le soir. */
export function FormulaireJournal({ projetId, jour, valeurs, effectifPointe }: { projetId: string; jour: string; valeurs: ValeursJournal; effectifPointe: number }) {
  const [resultat, setResultat] = useState<Resultat | null>(null);
  const [enCours, demarrer] = useTransition();
  const routeur = useRouter();
  const [lignes, setLignes] = useState<LigneSaisie[]>(() =>
    valeurs.materiels.length
      ? valeurs.materiels.map((m, i) => ({ cle: i, sens: m.sens, designation: m.designation, quantite: afficherQuantite(m.quantite), unite: m.unite, reference: m.reference ?? "" }))
      : [{ cle: 0, sens: "livre", designation: "", quantite: "", unite: "", reference: "" }],
  );
  const changer = (cle: number, champ: keyof LigneSaisie, v: string) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, [champ]: v } : l)));

  const envoyer = (d: FormData) => {
    setResultat(null);
    demarrer(async () => {
      const r = await enregistrerJournal(projetId, jour, d);
      setResultat(r);
      if (r.ok) routeur.refresh();
    });
  };

  return (
    <form action={envoyer} className="space-y-5 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4">
      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-2 text-sm font-semibold">Conditions et effectifs</legend>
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
        <Champ libelle="Ouvriers" precision={effectifPointe > 0 ? `${effectifPointe} intervenant(s) pointé(s) ce jour.` : undefined}>
          <input name="effectifOuvriers" inputMode="numeric" defaultValue={valeurs.effectifOuvriers || effectifPointe || ""} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Encadrement">
          <input name="effectifEncadrement" inputMode="numeric" defaultValue={valeurs.effectifEncadrement || ""} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Sous-traitants">
          <input name="effectifSousTraitants" inputMode="numeric" defaultValue={valeurs.effectifSousTraitants || ""} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-[1fr_10rem]">
        <legend className="mb-2 text-sm font-semibold">Travaux</legend>
        <Champ libelle="Travaux réalisés" precision="Ouvrages, zones, niveaux : ce qui a été fait aujourd'hui.">
          <textarea name="travauxRealises" rows={4} maxLength={4000} defaultValue={valeurs.travauxRealises ?? ""} className={CLASSE_ZONE} />
        </Champ>
        <Champ libelle="Avancement (%)" precision="Avancement global du chantier ce soir.">
          <input name="avancement" inputMode="numeric" defaultValue={valeurs.avancement ?? ""} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <legend className="mb-2 text-sm font-semibold">Sécurité</legend>
        <Champ libelle="EPI portés par tous">
          <select name="epiConformes" defaultValue={valeurs.epiConformes === null ? "" : valeurs.epiConformes ? "oui" : "non"} className={CLASSE_CHAMP}>
            <option value="">Non contrôlé</option>
            <option value="oui">Oui</option>
            <option value="non">Non</option>
          </select>
        </Champ>
        <Champ libelle="Observations sécurité" precision="Casques, chaussures, harnais, balisage, accès.">
          <textarea name="securite" rows={2} maxLength={2000} defaultValue={valeurs.securite ?? ""} className={CLASSE_ZONE} />
        </Champ>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Matériel et matériaux</legend>
        <div className="space-y-2">
          {lignes.map((l) => (
            <div key={l.cle} className="grid gap-2 sm:grid-cols-[8rem_1fr_6rem_5rem_9rem_auto]">
              <select name="materielSens" value={l.sens} onChange={(e) => changer(l.cle, "sens", e.target.value)} aria-label="Livré ou consommé" className={CLASSE_CHAMP}>
                <option value="livre">Livré</option>
                <option value="consomme">Consommé</option>
              </select>
              <input name="materielDesignation" value={l.designation} onChange={(e) => changer(l.cle, "designation", e.target.value)} placeholder="Ciment CPJ 45, fer de 10…" aria-label="Désignation" className={CLASSE_CHAMP} />
              <input name="materielQuantite" value={l.quantite} onChange={(e) => changer(l.cle, "quantite", e.target.value)} placeholder="Qté" inputMode="decimal" aria-label="Quantité" className={`${CLASSE_CHAMP} chiffres`} />
              <input name="materielUnite" value={l.unite} onChange={(e) => changer(l.cle, "unite", e.target.value)} placeholder="sacs" aria-label="Unité" className={CLASSE_CHAMP} />
              <input name="materielReference" value={l.reference} onChange={(e) => changer(l.cle, "reference", e.target.value)} placeholder="Bon de livraison" aria-label="Référence" className={CLASSE_CHAMP} />
              <button type="button" onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))} className="h-cible px-2 text-sm text-[var(--encre-faible)] hover:text-danger-600" aria-label="Retirer la ligne">
                ✕
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setLignes((ls) => [...ls, { cle: Math.max(0, ...ls.map((x) => x.cle)) + 1, sens: "consomme", designation: "", quantite: "", unite: "", reference: "" }])}
          className="mt-2 text-sm font-semibold text-marque-600 hover:underline"
        >
          + Ajouter une ligne
        </button>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold">Faits du jour</legend>
        <Champ libelle="Incidents" precision="Accident, casse, retard de livraison, panne d'engin.">
          <textarea name="incidents" rows={2} maxLength={2000} defaultValue={valeurs.incidents ?? ""} className={CLASSE_ZONE} />
        </Champ>
        <Champ libelle="Décisions" precision="Prises sur place, et par qui.">
          <textarea name="decisions" rows={2} maxLength={2000} defaultValue={valeurs.decisions ?? ""} className={CLASSE_ZONE} />
        </Champ>
        <div className="sm:col-span-2">
          <Champ libelle="Observations">
            <textarea name="observations" rows={2} maxLength={2000} defaultValue={valeurs.observations ?? ""} className={CLASSE_ZONE} />
          </Champ>
        </div>
      </fieldset>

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
            const motif = await saisir({ titre: "Renvoyer la page", libelle: "Ce qu'il faut reprendre", minimum: 3, maximum: 1000, action: "Renvoyer" });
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
            if (await confirmer("Valider cette page du journal ? Elle ne se modifiera plus.")) lancer(() => deciderJournal(projetId, journalId, "valide", ""));
          }}
          className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50"
        >
          Valider la page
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
