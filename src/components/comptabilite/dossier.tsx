"use client";

import { useState } from "react";

import { confirmer } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP } from "@/components/ui/primitives";
import { enregistrerNote, reprendre, transmettre } from "@/modules/comptabilite/dossier-actions";

const SECONDAIRE = "h-cible rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)] disabled:opacity-50";

/** Note de recommandations et transmission : la dernière pièce du dossier. */
export function NoteDossier({ mois, libelle, note, termine }: { mois: string; libelle: string; note: string; termine: boolean }) {
  const op = useOperation();
  const [texte, setTexte] = useState(note);
  const envoyer = async () => {
    if (!(await confirmer(`Transmettre le dossier de ${libelle} ? Ses états seront figés tels qu'ils sont, et la direction sera prévenue.`, { action: "Transmettre" }))) return;
    op.lancer(() => transmettre(mois, texte));
  };
  return (
    <div>
      <textarea
        aria-label="Note de recommandations"
        rows={8}
        maxLength={8000}
        value={texte}
        onChange={(e) => setTexte(e.target.value)}
        placeholder="Ce que les chiffres du mois disent, ce qui inquiète, ce que vous recommandez à la direction."
        className={`${CLASSE_CHAMP} h-auto py-2.5 leading-relaxed`}
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={op.enCours || texte === note} onClick={() => op.lancer(() => enregistrerNote(mois, texte))} className={SECONDAIRE}>
          Enregistrer la note
        </button>
        {termine && (
          <button
            type="button"
            disabled={op.enCours}
            onClick={envoyer}
            className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50"
          >
            Transmettre à la direction
          </button>
        )}
        {!termine && <p className="text-sm text-[var(--encre-faible)]">La transmission s&apos;ouvre une fois le mois terminé.</p>}
      </div>
      <Retour resultat={op.resultat} />
    </div>
  );
}

export function ReprendreDossier({ mois, libelle }: { mois: string; libelle: string }) {
  const op = useOperation();
  return (
    <div>
      <button
        type="button"
        disabled={op.enCours}
        onClick={async () => {
          if (await confirmer(`Reprendre le dossier de ${libelle} ? Ses états seront recalculés et il faudra le transmettre de nouveau.`, { action: "Reprendre" })) op.lancer(() => reprendre(mois));
        }}
        className={SECONDAIRE}
      >
        Reprendre le dossier
      </button>
      {op.resultat && !op.resultat.ok && <Retour resultat={op.resultat} />}
    </div>
  );
}
