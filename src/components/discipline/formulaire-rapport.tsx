"use client";

import { ChoixFichiers } from "@/components/ui/fichiers";
import { FormulaireRepliable } from "@/components/ui/operations";
import { CLASSE_CHAMP, Champ } from "@/components/ui/primitives";
import { signaler } from "@/modules/discipline/actions";
import { CATEGORIES, SANCTIONS, TEXTE_MAX, TEXTE_MIN } from "@/modules/discipline/regles";

/** Le rapport du supérieur : des faits, une date, des pièces. Proposer une sanction n'est pas la prononcer. */
export function FormulaireRapport({ collaborateurs, aujourdhui, salarie }: { collaborateurs: { id: string; nom: string; poste: string }[]; aujourdhui: string; salarie?: string }) {
  const options = Object.entries(CATEGORIES);
  return (
    <FormulaireRepliable libelle="Rapporter des faits" titre="Rapport des faits" action={signaler} presentation="ample" valider="Transmettre à la direction">
      <div className="space-y-4">
        <p className="rounded-xl bg-[var(--surface-creuse)] px-3 py-2.5 text-sm">
          La personne n&apos;est pas prévenue de ce rapport : elle le sera si la direction lui demande des explications. Ne rapportez pas ici un droit de retrait exercé de bonne foi, ni un harcèlement subi ou signalé : ils ne se sanctionnent pas.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Champ libelle="Collaborateur">
            <select name="employeeId" required defaultValue={collaborateurs.some((c) => c.id === salarie) ? salarie : ""} className={CLASSE_CHAMP}>
              <option value="" disabled>
                — Choisir —
              </option>
              {collaborateurs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom} ({c.poste})
                </option>
              ))}
            </select>
          </Champ>
          <Champ libelle="Nature des faits">
            <select name="categorie" required defaultValue="" className={CLASSE_CHAMP}>
              <option value="" disabled>
                — Choisir —
              </option>
              <optgroup label="Manquements">
                {options.filter(([, c]) => !c.lourde).map(([cle, c]) => (
                  <option key={cle} value={cle}>
                    {c.libelle}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Peut constituer une faute lourde">
                {options.filter(([, c]) => c.lourde).map(([cle, c]) => (
                  <option key={cle} value={cle}>
                    {c.libelle}
                  </option>
                ))}
              </optgroup>
            </select>
          </Champ>
          <Champ libelle="Date des faits">
            <input type="date" name="faitsLe" required max={aujourdhui} defaultValue={aujourdhui} className={CLASSE_CHAMP} />
          </Champ>
          <Champ libelle="Connus de l'entreprise le" precision="Le délai pour sanctionner court de ce jour.">
            <input type="date" name="connuLe" required max={aujourdhui} defaultValue={aujourdhui} className={CLASSE_CHAMP} />
          </Champ>
          <Champ libelle="Lieu (facultatif)">
            <input name="lieu" maxLength={200} className={CLASSE_CHAMP} />
          </Champ>
          <Champ libelle="Témoins (facultatif)" precision="La personne concernée ne les verra pas.">
            <input name="temoins" maxLength={500} className={CLASSE_CHAMP} />
          </Champ>
        </div>
        <Champ libelle="Ce qui s'est passé" precision="Des faits précis et vérifiables, sans jugement. La personne les lira dans la demande d'explications.">
          <textarea name="faits" required minLength={TEXTE_MIN} maxLength={TEXTE_MAX} rows={5} className={`${CLASSE_CHAMP} h-auto py-2`} />
        </Champ>
        <Champ libelle="Sanction proposée (facultatif)" precision="Un avis pour la direction, qui décide.">
          <select name="sanctionProposee" defaultValue="" className={CLASSE_CHAMP}>
            <option value="">Aucune proposition</option>
            {Object.entries(SANCTIONS).map(([cle, s]) => (
              <option key={cle} value={cle}>
                {s.libelle}
              </option>
            ))}
          </select>
        </Champ>
        <ChoixFichiers name="pieces" libelle="Joindre des pièces" />
      </div>
    </FormulaireRepliable>
  );
}
