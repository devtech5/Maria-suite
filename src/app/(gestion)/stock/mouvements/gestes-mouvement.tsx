"use client";

import { useState } from "react";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { symboleCourt } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie } from "@/lib/saisie-montant";
import { annulerMouvement, modifierMouvement, supprimerMouvement } from "@/modules/stock/actions";

const BOUTON = "rounded-lg px-2 py-0.5 text-xs font-semibold disabled:opacity-50";

/**
 * Gestes sur un mouvement saisi à la main, pour qui administre les
 * mouvements : modifier (contre-mouvement puis nouvelle saisie), annuler
 * (contre-mouvement), supprimer (la ligne et son contre-mouvement sortent
 * ensemble). Le serveur revérifie tout.
 */
export function GestesMouvement({
  id,
  piece,
  quantite,
  coutUnitaire,
  motif,
  entree,
  gestes,
}: {
  id: string;
  piece: string;
  /** Quantité absolue, lisible (« 1,5 »). */
  quantite: string;
  coutUnitaire: number;
  motif: string | null;
  entree: boolean;
  gestes: { modifier: boolean; annuler: boolean; supprimer: boolean };
}) {
  const op = useOperation();
  const [ouvert, setOuvert] = useState(false);
  const [valeurs, setValeurs] = useState({ quantite, cout: montantEnSaisie(coutUnitaire), motif: motif ?? "" });
  if (!gestes.modifier && !gestes.annuler && !gestes.supprimer) return null;
  return (
    <span className="flex flex-wrap justify-end gap-1">
      {gestes.modifier && (
        <button
          type="button"
          onClick={() => {
            setValeurs({ quantite, cout: montantEnSaisie(coutUnitaire), motif: motif ?? "" });
            setOuvert(true);
          }}
          className={`${BOUTON} text-marque-600 hover:bg-[var(--surface-creuse)]`}
        >
          Modifier
        </button>
      )}
      {gestes.annuler && (
        <button
          type="button"
          disabled={op.enCours}
          onClick={async () => {
            const m = await saisir({
              titre: `Annuler le mouvement ${piece} ?`,
              detail: "Un contre-mouvement de quantité opposée, daté du jour, le compense. La ligne reste visible, barrée. Un transfert s'annule des deux côtés.",
              libelle: "Motif de l'annulation",
              placeholder: "Erreur de saisie, mauvais dépôt…",
              minimum: 3,
              maximum: 200,
              action: "Annuler le mouvement",
            });
            if (m !== null) op.lancer(() => annulerMouvement(id, m));
          }}
          className={`${BOUTON} text-danger-600 hover:bg-danger-50`}
        >
          Annuler
        </button>
      )}
      {gestes.supprimer && (
        <button
          type="button"
          disabled={op.enCours}
          onClick={async () => {
            if (await confirmer(`Supprimer le mouvement ${piece} ? Il est annulé s'il ne l'était pas, puis la ligne et son contre-mouvement sortent du journal ensemble : le stock ne bouge pas.`)) {
              op.lancer(() => supprimerMouvement(id));
            }
          }}
          className={`${BOUTON} text-danger-600 hover:bg-danger-50`}
        >
          Supprimer
        </button>
      )}
      {op.resultat && <Retour resultat={op.resultat} />}
      <Fenetre ouverte={ouvert} titre={`Modifier le mouvement ${piece}`} onFermer={() => setOuvert(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            op.lancer(() => modifierMouvement(id, { quantite: valeurs.quantite, coutUnitaire: entree ? valeurs.cout : undefined, motif: valeurs.motif }), () => setOuvert(false));
          }}
          className="space-y-3 px-5 py-4"
        >
          <p className="rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-xs text-[var(--encre-douce)]">
            Le mouvement ne se réécrit pas : il est compensé par un contre-mouvement, puis ressaisi avec ces valeurs, daté du jour. Article, dépôt et sens ne
            changent pas.
          </p>
          <Champ libelle={entree ? "Quantité entrée" : "Quantité sortie"}>
            <input value={valeurs.quantite} onChange={(e) => setValeurs({ ...valeurs, quantite: e.target.value })} inputMode="decimal" required className={`${CLASSE_CHAMP} chiffres`} />
          </Champ>
          {entree && (
            <Champ libelle={`Coût unitaire (${symboleCourt()})`}>
              <input value={valeurs.cout} onChange={(e) => setValeurs({ ...valeurs, cout: e.target.value })} inputMode={clavierMontant()} className={`${CLASSE_CHAMP} chiffres`} />
            </Champ>
          )}
          <Champ libelle="Motif">
            <input value={valeurs.motif} onChange={(e) => setValeurs({ ...valeurs, motif: e.target.value })} maxLength={200} className={CLASSE_CHAMP} />
          </Champ>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOuvert(false)} className="text-sm text-[var(--encre-faible)] hover:underline">
              Fermer
            </button>
            <button type="submit" disabled={op.enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
              {op.enCours ? "Enregistrement…" : "Enregistrer"}
            </button>
          </div>
        </form>
      </Fenetre>
    </span>
  );
}
