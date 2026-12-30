"use client";

import { useState, type ReactNode } from "react";

import { useApercu } from "@/components/ui/apercu";
import { confirmer } from "@/components/ui/dialogues";
import { ChoixFichiers } from "@/components/ui/fichiers";
import { FormulaireRepliable, Retour, useOperation, type Resultat } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import {
  annulerSanction,
  classer,
  confirmerLecture,
  contester,
  demanderExplications,
  expliquer,
  noterInspection,
  ouvrirPieceDiscipline,
  remettre,
  repondreRecours,
  retirer,
  sanctionner,
} from "@/modules/discipline/actions";
import { SANCTIONS, TEXTE_MAX, TEXTE_MIN, type Sanction } from "@/modules/discipline/regles";
import type { PieceVue } from "@/modules/discipline/requetes";

const PRINCIPAL = "h-cible rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50";
const SECONDAIRE = "rounded-lg border border-[var(--filet)] px-2.5 py-1.5 text-xs font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";
const ZONE = `${CLASSE_CHAMP} h-auto py-2`;

function Bouton({ libelle, question, detail, faire, principal = false }: { libelle: string; question?: string; detail?: string; faire: () => Promise<Resultat>; principal?: boolean }) {
  const op = useOperation();
  return (
    <div>
      <button type="button" disabled={op.enCours} onClick={async () => (!question || (await confirmer(question, { detail, action: libelle }))) && op.lancer(faire)} className={principal ? PRINCIPAL : SECONDAIRE}>
        {libelle}
      </button>
      <Retour resultat={op.resultat} />
    </div>
  );
}

/** Une fenêtre et un seul texte à écrire. */
function GesteTexte({ libelle, titre, champ, precision, action, valider }: { libelle: string; titre: string; champ: string; precision?: string; action: (texte: string) => Promise<Resultat>; valider: string }) {
  return (
    <FormulaireRepliable libelle={libelle} titre={titre} action={(d) => action(String(d.get("texte") ?? ""))} variante="discret" valider={valider}>
      <Champ libelle={champ} precision={precision}>
        <textarea name="texte" required minLength={TEXTE_MIN} maxLength={TEXTE_MAX} rows={6} className={ZONE} />
      </Champ>
    </FormulaireRepliable>
  );
}

export const BoutonDemander = ({ id, heures }: { id: string; heures: number }) => (
  <Bouton principal libelle="Demander des explications" question="Demander des explications à la personne ?" detail={`Elle lira les faits rapportés, sans les témoins ni la sanction proposée, et aura ${heures} heures pour répondre après la remise.`} faire={() => demanderExplications(id)} />
);

export const BoutonRetirer = ({ id }: { id: string }) => <Bouton libelle="Retirer ce rapport" question="Retirer ce rapport ?" detail="La personne n'a rien reçu ; le dossier disparaît." faire={() => retirer(id)} />;

export const BoutonClasser = ({ id }: { id: string }) => (
  <GesteTexte libelle="Classer sans suite" titre="Classer sans suite" champ="Pourquoi aucune sanction n'est prononcée" action={(t) => classer(id, t)} valider="Classer" />
);

export const BoutonContester = ({ id, jours }: { id: string; jours: number }) => (
  <GesteTexte libelle="Contester la décision" titre="Votre réclamation" champ="Pourquoi vous contestez cette décision" precision={`La direction vous doit une réponse écrite sous ${jours} jours. Vous pouvez aussi saisir l'inspection du travail.`} action={(t) => contester(id, t)} valider="Envoyer" />
);

export const BoutonRepondre = ({ id }: { id: string }) => (
  <GesteTexte libelle="Répondre à la réclamation" titre="Réponse à la réclamation" champ="Votre réponse, que la personne lira" action={(t) => repondreRecours(id, t)} valider="Envoyer" />
);

export const BoutonAnnulerSanction = ({ id }: { id: string }) => (
  <GesteTexte libelle="Annuler la sanction" titre="Annuler la sanction" champ="Pourquoi la sanction est annulée" precision="L'absence posée avec une mise à pied est levée. Un bulletin déjà validé ne change pas." action={(t) => annulerSanction(id, t)} valider="Annuler la sanction" />
);

export const BoutonLu = ({ id }: { id: string }) => (
  <Bouton principal libelle="J'ai pris connaissance" question="Confirmer que vous avez lu cette décision ?" detail="Confirmer votre lecture ne veut pas dire que vous l'acceptez. Vous pourrez toujours la contester." faire={() => confirmerLecture(id)} />
);

export function BoutonRecu({ id }: { id: string }) {
  const faire = () => {
    const d = new FormData();
    d.set("id", id);
    return remettre(d);
  };
  return <Bouton libelle="J'ai reçu la demande" question="Confirmer que vous avez reçu cette demande ?" detail="Votre délai de réponse commence maintenant." faire={faire} />;
}

/** Remise sur papier, contre décharge : la direction note quand. */
export function FormulaireRemise({ id, jour, heure }: { id: string; jour: string; heure: string }) {
  return (
    <FormulaireRepliable libelle="Noter la remise" titre="Demande remise contre décharge" action={remettre} variante="discret">
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Champ libelle="Remise le">
          <input type="date" name="jour" required max={jour} defaultValue={jour} className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="À">
          <input type="time" name="heure" required defaultValue={heure} className={CLASSE_CHAMP} />
        </Champ>
      </div>
      <p className="mt-3 text-sm text-[var(--encre-douce)]">Le délai de réponse court de ce moment. Gardez l&apos;exemplaire signé par la personne.</p>
    </FormulaireRepliable>
  );
}

export function FormulaireExplications({ id, concerne }: { id: string; concerne: boolean }) {
  return (
    <FormulaireRepliable libelle={concerne ? "Donner mes explications" : "Saisir les explications"} titre="Explications" action={expliquer} presentation="ample" variante={concerne ? "principal" : "discret"} valider={concerne ? "Envoyer" : "Enregistrer"}>
      <input type="hidden" name="id" value={id} />
      <div className="space-y-4">
        {!concerne && (
          <Champ libelle="Comment elles ont été données">
            <select name="mode" defaultValue="papier" className={CLASSE_CHAMP}>
              <option value="papier">Par écrit, sur papier</option>
              <option value="oral">Oralement</option>
            </select>
          </Champ>
        )}
        <Champ libelle={concerne ? "Ce qui s'est passé, selon vous" : "Ce que la personne a dit ou écrit"} precision={concerne ? "Une fois envoyées, vos explications ne se modifient plus." : "Fidèlement, sans commentaire."}>
          <textarea name="texte" required minLength={TEXTE_MIN} maxLength={TEXTE_MAX} rows={8} className={ZONE} />
        </Champ>
        <Champ libelle={concerne ? "Qui vous assiste (facultatif)" : "Qui l'a assistée (facultatif)"} precision="Un délégué du personnel ou un collègue au choix.">
          <input name="assistePar" maxLength={200} className={CLASSE_CHAMP} />
        </Champ>
        <ChoixFichiers name="pieces" libelle="Joindre des pièces" />
      </div>
    </FormulaireRepliable>
  );
}

export function FormulaireSanction({ id, permises, proposee, lourde, cdd, demain }: { id: string; permises: Sanction[]; proposee: Sanction | null; lourde: boolean; cdd: boolean; demain: string }) {
  const [sanction, setSanction] = useState<Sanction>(proposee && permises.includes(proposee) ? proposee : permises[0]);
  const jours = SANCTIONS[sanction].jours;
  return (
    <FormulaireRepliable libelle="Prononcer une sanction" titre="Décision de la direction" action={sanctionner} presentation="ample" valider="Prononcer la sanction">
      <input type="hidden" name="id" value={id} />
      <div className="space-y-4">
        <Champ libelle="Sanction">
          <select name="sanction" value={sanction} onChange={(e) => setSanction(e.target.value as Sanction)} className={CLASSE_CHAMP}>
            {permises.map((s) => (
              <option key={s} value={s}>
                {SANCTIONS[s].libelle}
              </option>
            ))}
          </select>
        </Champ>
        {jours && (
          <div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Champ libelle="Premier jour">
                <input type="date" name="debut" required defaultValue={demain} className={CLASSE_CHAMP} />
              </Champ>
              <Champ libelle="Dernier jour">
                <input type="date" name="fin" required defaultValue={demain} className={CLASSE_CHAMP} />
              </Champ>
            </div>
            <p className="mt-2 text-sm text-[var(--encre-douce)]">
              De {jours[0]} à {jours[1]} jours de calendrier. Une absence non rémunérée est posée aussitôt : les présences et la paie du mois la suivent.
            </p>
          </div>
        )}
        {sanction === "licenciement" && (
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="fauteLourde" defaultChecked={lourde} className="size-4" />
              Faute lourde
            </label>
            <p className="rounded-xl bg-alerte-50 px-3 py-2.5 text-sm text-alerte-600">
              {cdd ? "Ce contrat à durée déterminée ne se rompt avant son terme que pour une faute lourde. " : ""}
              Faites relire la lettre par un juriste ou l&apos;inspection du travail. La fiche du collaborateur ne change pas toute seule : fermez-la au Personnel à la date du départ.
            </p>
          </div>
        )}
        <Champ libelle="Motifs de la décision" precision="Repris mot pour mot dans la notification. Répondez aux explications de la personne.">
          <textarea name="motifs" required minLength={TEXTE_MIN} maxLength={TEXTE_MAX} rows={7} className={ZONE} />
        </Champ>
      </div>
    </FormulaireRepliable>
  );
}

export function FormulaireInspection({ id, jour }: { id: string; jour: string }) {
  return (
    <FormulaireRepliable libelle="Noter la copie à l'inspection" titre="Copie à l'inspection du travail" action={noterInspection} variante="discret">
      <input type="hidden" name="id" value={id} />
      <Champ libelle="Remise le">
        <input type="date" name="jour" required max={jour} defaultValue={jour} className={CLASSE_CHAMP} />
      </Champ>
    </FormulaireRepliable>
  );
}

export function PiecesDossier({ pieces, vide }: { pieces: PieceVue[]; vide?: ReactNode }) {
  const { ouvrir, fenetre } = useApercu();
  if (pieces.length === 0) return vide ?? null;
  return (
    <>
      <ul className="mt-3 flex flex-wrap gap-2">
        {pieces.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => ouvrir({ titre: p.nom, nomFichier: p.nom, typeMime: p.typeMime, signer: () => ouvrirPieceDiscipline(p.id) })} className={SECONDAIRE}>
              📎 <span translate="no">{p.nom}</span>
            </button>
          </li>
        ))}
      </ul>
      {fenetre}
    </>
  );
}
