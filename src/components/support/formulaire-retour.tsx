"use client";

import { FormulaireRepliable } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { envoyerRetour } from "@/modules/support/actions";
import { DESCRIPTION_MAX, NATURES, TITRE_MAX } from "@/modules/support/regles";

export function FormulaireRetour({ ecrans, reliee }: { ecrans: string[]; reliee: boolean }) {
  return (
    <FormulaireRepliable libelle="Écrire au support" titre="Écrire au support" action={envoyerRetour} valider="Envoyer">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Champ libelle="C'est">
            <select name="nature" required defaultValue="probleme" className={CLASSE_CHAMP}>
              {Object.entries(NATURES).map(([cle, libelle]) => (
                <option key={cle} value={cle}>
                  {libelle}
                </option>
              ))}
            </select>
          </Champ>
          <Champ libelle="Écran concerné (facultatif)">
            <select name="ecran" defaultValue="" className={CLASSE_CHAMP}>
              <option value="">Toute l&apos;application</option>
              {ecrans.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
          </Champ>
        </div>
        <Champ libelle="En quelques mots">
          <input name="titre" required minLength={3} maxLength={TITRE_MAX} placeholder="Le total du devis ne s'affiche pas" className={CLASSE_CHAMP} />
        </Champ>
        <Champ libelle="Ce qui se passe, ou ce que vous aimeriez">
          <textarea name="description" required minLength={10} maxLength={DESCRIPTION_MAX} rows={6} placeholder="Ce que vous faisiez, ce que vous avez vu, ce que vous attendiez." className={`${CLASSE_CHAMP} h-auto! py-2`} />
        </Champ>
        {reliee && (
          <p className="rounded-xl bg-[var(--surface-creuse)] px-3 py-2.5 text-sm">
            Votre message part chez l&apos;éditeur de l&apos;application, avec le nom de l&apos;entreprise et l&apos;écran choisi. Votre nom n&apos;est pas transmis. N&apos;écrivez ni mot de passe, ni nom de client, ni montant.
          </p>
        )}
      </div>
    </FormulaireRepliable>
  );
}
