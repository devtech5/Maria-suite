"use client";

import { useState, type ReactNode } from "react";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { clavierMontant, montantEnSaisie } from "@/lib/saisie-montant";
import { annulerBonPaiement, modifierBonPaiement, supprimerBonPaiement } from "@/modules/personnes/actions";

import { MOYENS } from "./formulaires";

/** Ce qu'un bon remet dans le formulaire de modification. */
export interface ValeursBon {
  id: string;
  numero: string;
  intervenant: string;
  montant: number;
  moyen: string;
  reference: string | null;
  notes: string | null;
}

/**
 * Gestes sur un bon de paiement : afficher la fiche ; pour qui administre les
 * bons, modifier, annuler (motif) ou supprimer. `gestesBonPaiement` décide,
 * chaque action revérifie.
 */
export function ActionsBonPaiement({
  valeurs,
  gestes,
  fiche,
}: {
  valeurs: ValeursBon;
  gestes: { modifier: boolean; annuler: boolean; supprimer: boolean };
  fiche: ReactNode;
}) {
  const op = useOperation();
  const [ouverte, setOuverte] = useState(false);
  const lien = "text-xs font-semibold hover:underline disabled:opacity-50";

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-x-2.5 gap-y-1">
        <button type="button" onClick={() => setOuverte(true)} className={`${lien} text-marque-600`}>
          Afficher
        </button>
        {gestes.modifier && (
          <FormulaireRepliable libelle="Modifier" titre={`Modifier le bon ${valeurs.numero}`} action={modifierBonPaiement} variante="discret">
            <input type="hidden" name="id" value={valeurs.id} />
            <p className="mb-3 rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-xs text-[var(--encre-douce)]">
              Bon versé à {valeurs.intervenant}. Si le montant ou le moyen change, l&apos;écriture du versement est contrepassée et une nouvelle passée, datées du jour.
              Référence et notes seules ne touchent pas à la comptabilité.
            </p>
            {/* La clé suit les valeurs : rouvert après une modification, le formulaire repart du bon corrigé. */}
            <div key={JSON.stringify(valeurs)} className="grid gap-3 sm:grid-cols-2">
              <Champ libelle="Montant versé">
                <input name="montant" inputMode={clavierMontant()} required defaultValue={montantEnSaisie(valeurs.montant)} className={`${CLASSE_CHAMP} chiffres`} />
              </Champ>
              <Champ libelle="Moyen">
                <select name="moyen" defaultValue={valeurs.moyen} className={CLASSE_CHAMP}>
                  {MOYENS.map((m) => (
                    <option key={m.valeur} value={m.valeur}>
                      {m.libelle}
                    </option>
                  ))}
                </select>
              </Champ>
              <Champ libelle="Référence">
                <input name="reference" maxLength={60} defaultValue={valeurs.reference ?? undefined} className={`${CLASSE_CHAMP} chiffres`} />
              </Champ>
              <Champ libelle="Notes">
                <input name="notes" maxLength={200} defaultValue={valeurs.notes ?? undefined} className={CLASSE_CHAMP} />
              </Champ>
            </div>
          </FormulaireRepliable>
        )}
        {gestes.annuler && (
          <button
            type="button"
            disabled={op.enCours}
            onClick={async () => {
              const motif = await saisir({
                titre: `Annuler le bon ${valeurs.numero} ?`,
                detail: "Son écriture est contrepassée, datée du jour : l'argent revient en caisse et le bon ne compte plus dans ce qui a été réglé. Le numéro reste, barré.",
                libelle: "Motif de l'annulation",
                placeholder: "Bon émis deux fois, mauvais intervenant…",
                minimum: 3,
                maximum: 300,
                action: "Annuler le bon",
              });
              if (motif !== null) op.lancer(() => annulerBonPaiement(valeurs.id, motif));
            }}
            className={`${lien} text-danger-600`}
          >
            Annuler
          </button>
        )}
        {gestes.supprimer && (
          <button
            type="button"
            disabled={op.enCours}
            onClick={async () => {
              if (
                await confirmer(
                  `Supprimer le bon ${valeurs.numero} ? S'il n'est pas déjà annulé, son écriture est contrepassée et l'argent revient en caisse. Il sort de la liste ; son numéro n'est pas réattribué et la console des données peut le restaurer.`,
                )
              ) {
                op.lancer(() => supprimerBonPaiement(valeurs.id));
              }
            }}
            className={`${lien} text-danger-600`}
          >
            Supprimer
          </button>
        )}
      </div>
      <Retour resultat={op.resultat} />
      <Fenetre ouverte={ouverte} titre={`Bon de paiement ${valeurs.numero}`} onFermer={() => setOuverte(false)}>
        <div className="px-5 py-4 text-sm">{fiche}</div>
        <div className="sticky bottom-0 flex justify-end gap-2 border-t border-[var(--filet)] bg-[var(--surface)] px-5 py-3">
          <button type="button" onClick={() => setOuverte(false)} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700">
            Fermer
          </button>
        </div>
      </Fenetre>
    </div>
  );
}
