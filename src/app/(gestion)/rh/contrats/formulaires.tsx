"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";

import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { annulerContrat, genererContrat, marquerContratSigne, type EtatContrat } from "@/modules/personnes/actions-contrats";
import { DUREE_LEGALE_HEBDO, LIBELLE_MODELE, MODELES_CONTRAT, type ModeleContrat } from "@/modules/personnes/contrats";
import { reglages, symboleDevise } from "@/lib/reglages";

export interface CollaborateurFormulaire {
  id: string;
  nom: string;
  matricule: string;
  poste: string;
  modele: ModeleContrat;
  debut: string;
  fin: string | null;
  essaiMois: number;
  salaireBase: number;
}

const ARGENT = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

/**
 * Générer un contrat : on choisit le collaborateur, le formulaire reprend sa
 * fiche (modèle selon le type de contrat, dates, essai selon la catégorie du
 * poste) ; tout reste modifiable avant la génération, sauf le salaire, qui
 * vient de la fiche.
 */
export function FormulaireContrat({
  collaborateurs,
  signataireNom,
  ville,
}: {
  collaborateurs: CollaborateurFormulaire[];
  signataireNom: string;
  ville: string;
}) {
  const [etat, action, enCours] = useActionState<EtatContrat, FormData>(genererContrat, {});
  const [choisi, setChoisi] = useState<CollaborateurFormulaire | null>(null);
  const [modele, setModele] = useState<ModeleContrat>("cdi");
  const [debut, setDebut] = useState("");
  const [fin, setFin] = useState("");
  const [essai, setEssai] = useState(1);

  function choisir(id: string) {
    const c = collaborateurs.find((x) => x.id === id) ?? null;
    setChoisi(c);
    if (!c) return;
    setModele(c.modele);
    setDebut(c.debut);
    setFin(c.fin ?? "");
    setEssai(c.modele === "stage" ? 0 : c.essaiMois);
  }

  return (
    <form action={action} className="mb-6 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 sm:p-5">
      <h2 className="text-base font-semibold">Générer un contrat de travail</h2>
      <p className="mb-3 mt-0.5 text-sm text-[var(--encre-douce)]">
        Modèle conforme au Code du travail ivoirien (loi n° 2015-532) et à la Convention collective interprofessionnelle. Les données du collaborateur et de {reglages().nomCourt} sont reprises de leurs fiches.
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Champ libelle="Collaborateur *" precision={choisi ? `Salaire de base de la fiche : ${ARGENT.format(choisi.salaireBase)} ${symboleDevise()}` : "Seuls les collaborateurs en poste figurent ici."}>
          <select name="employeeId" required defaultValue="" onChange={(e) => choisir(e.target.value)} className={CLASSE_CHAMP}>
            <option value="" disabled>
              Choisir…
            </option>
            {collaborateurs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom} · {c.matricule} · {c.poste}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Modèle *">
          <select name="modele" value={modele} onChange={(e) => setModele(e.target.value as ModeleContrat)} className={CLASSE_CHAMP}>
            {MODELES_CONTRAT.map((m) => (
              <option key={m} value={m}>
                {LIBELLE_MODELE[m]}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Date d'effet *">
          <input type="date" name="debut" required value={debut} onChange={(e) => setDebut(e.target.value)} className={CLASSE_CHAMP} />
        </Champ>
        {modele !== "cdi" && (
          <Champ libelle={modele === "cdd" ? "Date de fin *" : "Fin du stage"} precision={modele === "cdd" ? "Deux ans au plus, renouvellement compris." : undefined}>
            <input type="date" name="fin" required={modele === "cdd"} value={fin} onChange={(e) => setFin(e.target.value)} className={CLASSE_CHAMP} />
          </Champ>
        )}
        {modele === "cdd" && (
          <Champ libelle="Motif du CDD">
            <input name="motifCdd" maxLength={200} placeholder="Chantier de …, surcroît d'activité…" className={CLASSE_CHAMP} />
          </Champ>
        )}
        {modele !== "stage" && (
          <Champ libelle="Période d'essai" precision="Usage : 1 mois employés, 2 mois maîtrise, 3 mois cadres.">
            <select name="essaiMois" value={essai} onChange={(e) => setEssai(Number(e.target.value))} className={CLASSE_CHAMP}>
              <option value={0}>Sans période d&apos;essai</option>
              <option value={1}>1 mois</option>
              <option value={2}>2 mois</option>
              <option value={3}>3 mois</option>
            </select>
          </Champ>
        )}
        <Champ libelle="Lieu de travail *">
          <input name="lieuTravail" required maxLength={200} defaultValue={ville} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Heures par semaine *">
          <input type="number" name="dureeHebdo" required min={1} max={60} defaultValue={DUREE_LEGALE_HEBDO} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Signataire pour l'Employeur *">
          <input name="signataireNom" required maxLength={120} defaultValue={signataireNom} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Qualité du signataire *">
          <input name="signataireQualite" required maxLength={120} placeholder="Gérante, Responsable RH…" className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Champ libelle="Primes et avantages" precision="Transport, logement, prime de chantier… Laisser vide s'il n'y en a pas.">
          <textarea name="avantages" rows={2} maxLength={600} className={`${CLASSE_CHAMP} h-auto py-2`} />
        </Champ>
        <Champ libelle="Clauses particulières" precision="Ajoutées en article à part. Une ligne vide sépare deux paragraphes.">
          <textarea name="clausesParticulieres" rows={2} maxLength={3000} className={`${CLASSE_CHAMP} h-auto py-2`} />
        </Champ>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={enCours || collaborateurs.length === 0} className="h-cible rounded-lg bg-nuit px-4 text-sm font-semibold text-white hover:bg-nuit-profond disabled:opacity-50">
          {enCours ? "Génération…" : "Générer le contrat"}
        </button>
        {etat.message && (
          <p role="status" className={`text-sm ${etat.ok ? "text-valide-600" : "text-danger-600"}`}>
            {etat.message}{" "}
            {etat.ok && etat.id && (
              <Link href={`/imprimer/contrat-travail/${etat.id}`} className="font-semibold underline">
                Ouvrir et imprimer
              </Link>
            )}
          </p>
        )}
      </div>
    </form>
  );
}

export function GestesContrat({ id, signe, aujourdhui }: { id: string; signe: boolean; aujourdhui: string }) {
  const [mode, setMode] = useState<null | "signer" | "annuler">(null);
  const [valeur, setValeur] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  if (!mode) {
    return (
      <>
        {!signe && (
          <button
            type="button"
            onClick={() => {
              setValeur(aujourdhui);
              setMode("signer");
            }}
            className="text-sm text-[var(--encre-douce)] hover:underline"
          >
            Marquer signé
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setValeur("");
            setMode("annuler");
          }}
          className="text-sm text-danger-600 hover:underline"
        >
          Annuler
        </button>
      </>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-2">
      {mode === "signer" ? (
        <input type="date" value={valeur} onChange={(e) => setValeur(e.target.value)} aria-label="Date de signature" className="h-9 rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-2 text-sm" />
      ) : (
        <input value={valeur} onChange={(e) => setValeur(e.target.value)} maxLength={300} placeholder="Motif" aria-label="Motif de l'annulation" className="h-9 w-40 rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-2 text-sm" />
      )}
      <button
        type="button"
        disabled={enCours || !valeur.trim()}
        onClick={() =>
          demarrer(async () => {
            const r = mode === "signer" ? await marquerContratSigne(id, valeur) : await annulerContrat(id, valeur);
            setMessage(r.ok ? null : r.message);
            if (r.ok) setMode(null);
          })
        }
        className={`h-9 rounded-lg px-3 text-sm font-semibold text-white disabled:opacity-50 ${mode === "signer" ? "bg-nuit" : "bg-danger-600"}`}
      >
        Confirmer
      </button>
      <button type="button" onClick={() => setMode(null)} className="text-sm text-[var(--encre-douce)] hover:underline">
        Retour
      </button>
      {message && <span className="text-xs text-danger-600">{message}</span>}
    </span>
  );
}
