"use client";

import { useState } from "react";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie } from "@/lib/saisie-montant";
import { annulerPresence, pointerArrivee, pointerDepart, verserIntervenant } from "@/modules/projets/journal-actions";
import { FRACTIONS_JOURNEE } from "@/modules/projets/journal-regles";

export interface IntervenantOption {
  id: string;
  libelle: string;
}

/** Pointer l'arrivée d'un intervenant : choix, heure (maintenant par défaut). */
export function PointageArrivee({ projetId, jour, intervenants, heure }: { projetId: string; jour: string; intervenants: IntervenantOption[]; heure: string }) {
  if (intervenants.length === 0) return <p className="text-sm text-[var(--encre-faible)]">Tous les intervenants actifs sont déjà pointés ce jour-là, ou aucun n&apos;est enregistré dans le Personnel.</p>;
  return (
    <FormulaireRepliable libelle="+ Pointer une arrivée" titre="Arrivée sur le chantier" action={(d) => pointerArrivee(projetId, jour, d)}>
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <Champ libelle="Intervenant">
          <select name="workerId" required defaultValue="" className={CLASSE_CHAMP}>
            <option value="" disabled>
              Choisir…
            </option>
            {intervenants.map((i) => (
              <option key={i.id} value={i.id}>
                {i.libelle}
              </option>
            ))}
          </select>
        </Champ>
        <Champ libelle="Heure">
          <input name="heure" type="time" required defaultValue={heure} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
      </div>
    </FormulaireRepliable>
  );
}

/** Départ : heure, et fraction de journée retenue (proposée d'après les heures faites). */
export function PointageDepart({ projetId, presenceId, heure, fractionProposee, journee }: { projetId: string; presenceId: string; heure: string; fractionProposee: number; journee: boolean }) {
  const { resultat, enCours, lancer } = useOperation();
  const [h, setH] = useState(heure);
  const [fraction, setFraction] = useState(fractionProposee);
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <input type="time" value={h} onChange={(e) => setH(e.target.value)} aria-label="Heure de départ" className="h-9 rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-2 text-sm chiffres" />
      {journee && (
        <select value={fraction} onChange={(e) => setFraction(Number(e.target.value))} aria-label="Fraction de journée" className="h-9 rounded-lg border border-[var(--filet)] bg-[var(--fond)] px-2 text-sm">
          {FRACTIONS_JOURNEE.map((f) => (
            <option key={f.valeur} value={f.valeur}>
              {f.libelle}
            </option>
          ))}
        </select>
      )}
      <button
        type="button"
        disabled={enCours}
        onClick={() => lancer(() => pointerDepart(projetId, presenceId, h, journee ? fraction : 0))}
        className="h-9 rounded-lg bg-marque-600 px-3 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50"
      >
        Départ
      </button>
      <Retour resultat={resultat} />
    </div>
  );
}

export function AnnulationPresence({ projetId, presenceId, nom }: { projetId: string; presenceId: string; nom: string }) {
  const { resultat, enCours, lancer } = useOperation();
  return (
    <>
      <button
        type="button"
        disabled={enCours}
        onClick={async () => {
          if (!(await confirmer(`Annuler la présence de ${nom} ? Le pointage éventuel sera annulé par un pointage inverse.`))) return;
          const motif = await saisir({ titre: "Motif de l'annulation", libelle: "Motif", minimum: 3, maximum: 200, action: "Annuler la présence" });
          if (motif) lancer(() => annulerPresence(projetId, presenceId, motif));
        }}
        className="text-xs text-[var(--encre-faible)] hover:text-danger-600"
      >
        Annuler
      </button>
      <Retour resultat={resultat} />
    </>
  );
}

/** Verser à un intervenant au titre du chantier : paiement, acompte ou avance. */
export function VersementChantier({ projetId, workerId, nom, resteDu }: { projetId: string; workerId: string; nom: string; resteDu: number }) {
  return (
    <FormulaireRepliable libelle="Verser" titre={`Verser à ${nom}`} action={(d) => verserIntervenant(projetId, d)} variante="discret">
      <input type="hidden" name="workerId" value={workerId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle={`Montant (${symboleCourt()})`} precision={resteDu > 0 ? `Reste dû sur ce chantier : ${fmt(resteDu)} ${symboleCourt()}.` : "Rien n'est dû : ce sera une avance."}>
          <input name="montant" required inputMode={clavierMontant()} defaultValue={resteDu > 0 ? montantEnSaisie(resteDu) : ""} className={`${CLASSE_CHAMP} chiffres`} />
        </Champ>
        <Champ libelle="Moyen">
          <select name="moyen" defaultValue="especes" className={CLASSE_CHAMP}>
            <option value="especes">Espèces</option>
            <option value="mobile_money">Mobile money</option>
            <option value="banque">Banque</option>
            <option value="carte">Carte</option>
          </select>
        </Champ>
        <Champ libelle="Référence" precision="Transfert, chèque : facultatif.">
          <input name="reference" maxLength={60} className={CLASSE_CHAMP} />
        </Champ>
        <label className="flex items-center gap-2 self-end pb-3 text-sm">
          <input type="checkbox" name="avance" value="1" defaultChecked={resteDu <= 0} />
          C&apos;est une avance (travail pas encore pointé)
        </label>
      </div>
    </FormulaireRepliable>
  );
}
