"use client";

import { useState } from "react";

import { saisir } from "@/components/ui/dialogues";
import { ChoixFichiers } from "@/components/ui/fichiers";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { symboleDevise } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie } from "@/lib/saisie-montant";
import { ajouterRecommandation, avancerMission, creerCabinet, creerMission, deposerPiece, modifierCabinet, noterRencontre } from "@/modules/consultants/actions";
import { DOMAINES, GENRES_PIECE, GENRES_RENCONTRE, PERIODICITES, PRIORITES, SUITES_MISSION, type StatutMission } from "@/modules/consultants/regles";
import type { CabinetVu } from "@/modules/consultants/requetes";

type Membre = { userId: string; nom: string };
type Choix = { id: string; libelle: string };

const GRILLE = "grid gap-4 sm:grid-cols-2";
const LONG = "w-full rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-3.5 py-2.5 text-sm outline-none focus:border-marque-500";
const options = (table: Record<string, string>) =>
  Object.entries(table).map(([cle, libelle]) => (
    <option key={cle} value={cle}>
      {libelle}
    </option>
  ));

function ChampMembre({ nom, libelle, membres, valeur, precision }: { nom: string; libelle: string; membres: Membre[]; valeur?: string | null; precision?: string }) {
  return (
    <Champ libelle={libelle} precision={precision}>
      <select name={nom} defaultValue={valeur ?? ""} className={CLASSE_CHAMP}>
        <option value="">Personne</option>
        {membres.map((m) => (
          <option key={m.userId} value={m.userId} translate="no">
            {m.nom}
          </option>
        ))}
      </select>
    </Champ>
  );
}

function ChampMission({ missions }: { missions: Choix[] }) {
  if (missions.length === 0) return null;
  return (
    <Champ libelle="Mission concernée">
      <select name="missionId" defaultValue="" className={CLASSE_CHAMP}>
        <option value="">Aucune en particulier</option>
        {missions.map((m) => (
          <option key={m.id} value={m.id}>
            {m.libelle}
          </option>
        ))}
      </select>
    </Champ>
  );
}

/** Le cabinet : souvent un fournisseur déjà connu, dont on reprend alors la fiche. */
function Identite({ fournisseurs }: { fournisseurs: { id: string; nom: string }[] }) {
  const [connu, setConnu] = useState("");
  return (
    <>
      {fournisseurs.length > 0 && (
        <Champ libelle="Déjà fournisseur ?" precision="Sa fiche et ses factures sont reprises.">
          <select name="tiersId" value={connu} onChange={(e) => setConnu(e.target.value)} className={CLASSE_CHAMP}>
            <option value="">Non, nouveau cabinet</option>
            {fournisseurs.map((f) => (
              <option key={f.id} value={f.id} translate="no">
                {f.nom}
              </option>
            ))}
          </select>
        </Champ>
      )}
      {!connu && (
        <>
          <Champ libelle="Nom du cabinet">
            <input name="nom" required maxLength={120} className={CLASSE_CHAMP} />
          </Champ>
          <Champ libelle="Téléphone">
            <input name="telephone" type="tel" maxLength={40} className={CLASSE_CHAMP} />
          </Champ>
          <Champ libelle="E-mail">
            <input name="email" type="email" className={CLASSE_CHAMP} />
          </Champ>
          <Champ libelle="Ville">
            <input name="ville" maxLength={80} className={CLASSE_CHAMP} />
          </Champ>
        </>
      )}
      <Champ libelle="Interlocuteur">
        <input name="contactNom" maxLength={100} placeholder="Nom de la personne à joindre" className={CLASSE_CHAMP} />
      </Champ>
      <Champ libelle="Sa fonction">
        <input name="contactFonction" maxLength={80} placeholder="Expert-comptable, auditeur…" className={CLASSE_CHAMP} />
      </Champ>
    </>
  );
}

export function FormulaireCabinet({ membres, fournisseurs, initial: c }: { membres: Membre[]; fournisseurs: { id: string; nom: string }[]; initial?: CabinetVu }) {
  return (
    <FormulaireRepliable libelle={c ? "Modifier" : "Ajouter un cabinet"} titre={c ? "Modifier la fiche du cabinet" : "Nouveau cabinet"} presentation="ample" action={c ? (d) => modifierCabinet(c.id, d) : creerCabinet}>
      <div className={GRILLE}>
        {!c && <Identite fournisseurs={fournisseurs} />}
        <Champ libelle="Domaine">
          <select name="domaine" required defaultValue={c?.domaine ?? ""} className={CLASSE_CHAMP}>
            <option value="" disabled>
              Choisir…
            </option>
            {options(DOMAINES)}
          </select>
        </Champ>
        <ChampMembre nom="suiviParUserId" libelle="Suivi par" membres={membres} valeur={c?.suiviParUserId} precision="Reçoit les rappels de ce cabinet." />
        <div className="sm:col-span-2">
          <Champ libelle="Ce que le cabinet fait pour l'entreprise">
            <input name="objet" maxLength={300} defaultValue={c?.objet ?? ""} placeholder="Tenue des comptes, déclarations et états financiers" className={CLASSE_CHAMP} />
          </Champ>
        </div>
        <Champ libelle="Début du contrat">
          <input name="contratDebut" type="date" defaultValue={c?.contratDebut ?? ""} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Fin du contrat" precision="La cloche prévient avant cette date.">
          <input name="contratFin" type="date" defaultValue={c?.contratFin ?? ""} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle={`Honoraires (${symboleDevise()})`}>
          <input name="honoraires" inputMode={clavierMontant()} defaultValue={montantEnSaisie(c?.honoraires)} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Payables">
          <select name="periodicite" defaultValue={c?.periodicite ?? "mois"} className={CLASSE_CHAMP}>
            {options(PERIODICITES)}
          </select>
        </Champ>
        <Champ libelle="Référence du contrat">
          <input name="contratReference" maxLength={80} defaultValue={c?.contratReference ?? ""} className={CLASSE_CHAMP} />
        </Champ>
        {c && (
          <Champ libelle="Suivi">
            <select name="actif" defaultValue={c.actif ? "oui" : "non"} className={CLASSE_CHAMP}>
              <option value="oui">Le cabinet nous suit</option>
              <option value="non">Suivi clos</option>
            </select>
          </Champ>
        )}
        <div className="sm:col-span-2">
          <Champ libelle="Remarques">
            <textarea name="notes" rows={3} defaultValue={c?.notes ?? ""} className={LONG} />
          </Champ>
        </div>
      </div>
    </FormulaireRepliable>
  );
}

export function FormulaireMission({ cabinetId }: { cabinetId: string }) {
  return (
    <FormulaireRepliable libelle="Confier une mission" titre="Nouvelle mission" variante="discret" action={(d) => creerMission(cabinetId, d)}>
      <div className={GRILLE}>
        <div className="sm:col-span-2">
          <Champ libelle="Objet">
            <input name="objet" required minLength={3} maxLength={200} placeholder="États financiers de l'exercice" className={CLASSE_CHAMP} />
          </Champ>
        </div>
        <Champ libelle="Début">
          <input name="debut" type="date" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Échéance">
          <input name="echeance" type="date" className={CLASSE_CHAMP} />
        </Champ>
        <div className="sm:col-span-2">
          <Champ libelle="Ce qui est attendu">
            <textarea name="description" rows={4} className={LONG} />
          </Champ>
        </div>
      </div>
    </FormulaireRepliable>
  );
}

const GESTE: Partial<Record<StatutMission, string>> = { en_cours: "Démarrer", terminee: "Terminer", annulee: "Annuler" };

export function GestesMission({ id, numero, statut }: { id: string; numero: string; statut: StatutMission }) {
  const op = useOperation();
  const passer = async (vers: StatutMission) => {
    if (vers !== "annulee") return op.lancer(() => avancerMission(id, vers));
    const motif = await saisir({ titre: `Annuler ${numero} ?`, libelle: "Pourquoi", minimum: 3, maximum: 500, action: "Annuler la mission" });
    if (motif) op.lancer(() => avancerMission(id, vers, motif));
  };
  return (
    <>
      {SUITES_MISSION[statut].map((vers) => (
        <button key={vers} type="button" disabled={op.enCours} onClick={() => passer(vers)} className="h-8 rounded-lg border border-[var(--filet)] px-2.5 text-xs font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50">
          {GESTE[vers]}
        </button>
      ))}
      <Retour resultat={op.resultat} />
    </>
  );
}

export function FormulaireRencontre({ cabinetId, missions, aujourdhui }: { cabinetId: string; missions: Choix[]; aujourdhui: string }) {
  return (
    <FormulaireRepliable libelle="Noter une visite" titre="Visite, réunion ou audit" variante="discret" action={(d) => noterRencontre(cabinetId, d)}>
      <div className={GRILLE}>
        <Champ libelle="Type">
          <select name="genre" className={CLASSE_CHAMP}>
            {options(GENRES_RENCONTRE)}
          </select>
        </Champ>
        <Champ libelle="Date">
          <input name="jour" type="date" required defaultValue={aujourdhui} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Participants">
          <input name="participants" maxLength={300} className={CLASSE_CHAMP} />
        </Champ>
        <ChampMission missions={missions} />
        <div className="sm:col-span-2">
          <Champ libelle="Compte rendu">
            <textarea name="compteRendu" rows={5} className={LONG} />
          </Champ>
        </div>
      </div>
    </FormulaireRepliable>
  );
}

export function FormulairePiece({ cabinetId, missions, aujourdhui }: { cabinetId: string; missions: Choix[]; aujourdhui: string }) {
  return (
    <FormulaireRepliable libelle="Déposer un rapport" titre="Déposer un rapport ou une pièce" variante="discret" action={(d) => deposerPiece(cabinetId, d)}>
      <div className={GRILLE}>
        <div className="sm:col-span-2">
          <ChoixFichiers libelle="Fichier (PDF, image, Word ou Excel)" requis accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx" reduirePhotos={false} />
        </div>
        <Champ libelle="Type" precision="Un contrat reste réservé à qui gère les cabinets.">
          <select name="genre" className={CLASSE_CHAMP}>
            {options(GENRES_PIECE)}
          </select>
        </Champ>
        <Champ libelle="Reçu le">
          <input name="recueLe" type="date" required defaultValue={aujourdhui} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Nom" precision="Vide : le nom du fichier.">
          <input name="nom" maxLength={160} className={CLASSE_CHAMP} />
        </Champ>
        <ChampMission missions={missions} />
      </div>
    </FormulaireRepliable>
  );
}

export function FormulaireRecommandation({ cabinetId, missions, membres }: { cabinetId: string; missions: Choix[]; membres: Membre[] }) {
  return (
    <FormulaireRepliable libelle="Ajouter une recommandation" titre="Nouvelle recommandation" variante="discret" action={(d) => ajouterRecommandation(cabinetId, d)}>
      <div className={GRILLE}>
        <div className="sm:col-span-2">
          <Champ libelle="Ce que le cabinet demande de faire">
            <textarea name="texte" required minLength={3} maxLength={1000} rows={3} className={LONG} />
          </Champ>
        </div>
        <ChampMembre nom="responsableUserId" libelle="Confiée à" membres={membres} precision="Cette personne est prévenue et la déclare appliquée." />
        <Champ libelle="À appliquer avant le">
          <input name="echeance" type="date" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Priorité">
          <select name="priorite" defaultValue="normale" className={CLASSE_CHAMP}>
            {options(PRIORITES)}
          </select>
        </Champ>
        <ChampMission missions={missions} />
      </div>
    </FormulaireRepliable>
  );
}
