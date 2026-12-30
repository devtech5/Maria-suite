"use client";

import { useState } from "react";

import { CLASSE_CHAMP } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import {
  decompteCommande,
  lireLigne,
  lireLignes,
  lireRemiseCommande,
  montantLigne,
  remiseEnSaisie,
  type LigneCommandeInterne,
  type ModeRemise,
  type RemiseCommande,
} from "@/modules/tresorerie/commandes-internes";
import { nomDevise, symboleCourt, symboleDevise } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie } from "@/lib/saisie-montant";

/** Ligne en cours de saisie : les nombres restent du texte tant qu'on tape. */
interface LigneSaisie {
  cle: number;
  rubrique: string;
  designation: string;
  quantite: string;
  prixUnitaire: string;
  remiseMode: ModeRemise;
  /** « 10 », « 12,5 » pour cent, ou « 15 000 » francs. Vide : pas de remise. */
  remise: string;
}

let compteur = 0;
const ligneVide = (rubrique = ""): LigneSaisie => ({ cle: compteur++, rubrique, designation: "", quantite: "1", prixUnitaire: "", remiseMode: "pourcentage", remise: "" });
const enSaisie = (l: LigneCommandeInterne): LigneSaisie => {
  const r = remiseEnSaisie(l.remise);
  return { cle: compteur++, rubrique: l.rubrique, designation: l.designation, quantite: String(l.quantite), prixUnitaire: montantEnSaisie(l.prixUnitaire), remiseMode: r.mode, remise: r.saisie };
};
/** Ce que le serveur relit : la remise part en texte, avec son mode. */
const versEnvoi = (l: LigneSaisie) => ({
  rubrique: l.rubrique,
  designation: l.designation,
  quantite: l.quantite,
  prixUnitaire: l.prixUnitaire,
  remise: { mode: l.remiseMode, saisie: l.remise },
});

/** Champ de remise : la valeur, puis « % » ou « F ». */
function ChampRemise({
  libelle,
  mode,
  valeur,
  onMode,
  onValeur,
  nomMode,
  nomValeur,
  className = "",
}: {
  libelle: string;
  mode: ModeRemise;
  valeur: string;
  onMode: (m: ModeRemise) => void;
  onValeur: (v: string) => void;
  nomMode?: string;
  nomValeur?: string;
  className?: string;
}) {
  return (
    <div className={`flex h-9 min-w-0 overflow-hidden rounded-lg border border-[var(--filet)] bg-[var(--fond)] focus-within:border-marque-500 ${className}`}>
      <input
        aria-label={libelle}
        name={nomValeur}
        inputMode="decimal"
        value={valeur}
        onChange={(e) => onValeur(e.target.value)}
        placeholder="0"
        className="chiffres min-w-0 flex-1 bg-transparent px-2.5 text-right text-sm outline-none"
      />
      <select
        aria-label={`${libelle} : en pourcentage ou en ${nomDevise()}`}
        name={nomMode}
        value={mode}
        onChange={(e) => onMode(e.target.value as ModeRemise)}
        className="border-l border-[var(--filet)] bg-[var(--surface-creuse)] px-1.5 text-sm font-semibold outline-none"
      >
        <option value="pourcentage">%</option>
        <option value="montant">{symboleCourt()}</option>
      </select>
    </div>
  );
}

const GRILLE = "md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.8fr)_minmax(0,0.5fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_auto]";

/**
 * Lignes du bon : rubrique, désignation, quantité, prix unitaire et remise
 * (en % ou en francs), puis la remise sur l'ensemble du bon. Les montants
 * se calculent comme le serveur le refera ; les lignes partent en JSON dans
 * le champ caché `lignes`, la remise du bon dans `remiseMode` et `remise`.
 */
export function LignesCommande({ initiales, remiseInitiale }: { initiales?: LigneCommandeInterne[]; remiseInitiale?: RemiseCommande | null }) {
  const [lignes, setLignes] = useState<LigneSaisie[]>(() => (initiales?.length ? initiales.map(enSaisie) : [ligneVide()]));
  const [remiseBon, setRemiseBon] = useState(() => remiseEnSaisie(remiseInitiale));
  const maj = (cle: number, patch: Partial<LigneSaisie>) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...patch } : l)));
  const envoi = lignes.map(versEnvoi);
  const lues = lireLignes(envoi);
  const remiseLue = typeof lues === "string" ? null : lireRemiseCommande({ mode: remiseBon.mode, saisie: remiseBon.saisie }, lues);
  const decompte = typeof lues === "string" || typeof remiseLue === "string" ? null : decompteCommande(lues, remiseLue);
  const rubriques = [...new Set(lignes.map((l) => l.rubrique.trim()).filter(Boolean))];

  return (
    <div className="space-y-2">
      <input type="hidden" name="lignes" value={JSON.stringify(envoi)} />
      <datalist id="rubriques-commande">
        {rubriques.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>
      <div className={`hidden gap-2 text-xs font-semibold text-[var(--encre-faible)] md:grid ${GRILLE}`}>
        <span>Rubrique</span>
        <span>Désignation</span>
        <span>Qté</span>
        <span>Prix unitaire ({symboleCourt()})</span>
        <span>Remise</span>
        <span className="text-right">Montant</span>
        <span className="w-8" />
      </div>
      {lignes.map((l, i) => {
        const une = lireLigne(versEnvoi(l), i + 1);
        const montant = une === null || typeof une === "string" ? null : montantLigne(une);
        return (
          <div key={l.cle} className={`grid gap-2 rounded-lg border border-[var(--filet)] p-2 md:items-center md:border-0 md:p-0 ${GRILLE}`}>
            <input
              aria-label={`Rubrique, ligne ${i + 1}`}
              list="rubriques-commande"
              value={l.rubrique}
              onChange={(e) => maj(l.cle, { rubrique: e.target.value })}
              placeholder="Achat d'ordinateurs"
              maxLength={120}
              className={`${CLASSE_CHAMP} h-9 text-sm`}
            />
            <input
              aria-label={`Désignation, ligne ${i + 1}`}
              value={l.designation}
              onChange={(e) => maj(l.cle, { designation: e.target.value })}
              placeholder="Ordinateur — poste Technicien"
              maxLength={200}
              className={`${CLASSE_CHAMP} h-9 text-sm`}
            />
            <input aria-label={`Quantité, ligne ${i + 1}`} inputMode="numeric" value={l.quantite} onChange={(e) => maj(l.cle, { quantite: e.target.value })} className={`${CLASSE_CHAMP} chiffres h-9 text-right text-sm`} />
            <input aria-label={`Prix unitaire, ligne ${i + 1}`} inputMode={clavierMontant()} value={l.prixUnitaire} onChange={(e) => maj(l.cle, { prixUnitaire: e.target.value })} className={`${CLASSE_CHAMP} chiffres h-9 text-right text-sm`} />
            <ChampRemise
              libelle={`Remise, ligne ${i + 1}`}
              mode={l.remiseMode}
              valeur={l.remise}
              onMode={(remiseMode) => maj(l.cle, { remiseMode })}
              onValeur={(remise) => maj(l.cle, { remise })}
            />
            <span className="chiffres text-right text-sm font-semibold">{montant === null ? "—" : `${fmt(montant)} ${symboleCourt()}`}</span>
            <button
              type="button"
              aria-label={`Retirer la ligne ${i + 1}`}
              disabled={lignes.length === 1}
              onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))}
              className="h-8 w-8 rounded-lg text-[var(--encre-faible)] hover:bg-danger-50 hover:text-danger-600 disabled:opacity-30"
            >
              ×
            </button>
          </div>
        );
      })}
      <div className="flex flex-wrap items-start justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => setLignes((ls) => [...ls, ligneVide(ls.at(-1)?.rubrique ?? "")])}
          className="rounded-lg border border-[var(--filet)] px-3 py-1.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]"
        >
          + Ajouter une ligne
        </button>
        <div className="ml-auto w-full max-w-xs space-y-1.5 text-sm">
          <div className="flex items-center justify-between gap-3">
            <span>Remise sur le bon</span>
            <ChampRemise
              libelle="Remise sur le bon"
              nomMode="remiseMode"
              nomValeur="remise"
              mode={remiseBon.mode}
              valeur={remiseBon.saisie}
              onMode={(mode) => setRemiseBon((r) => ({ ...r, mode }))}
              onValeur={(saisie) => setRemiseBon((r) => ({ ...r, saisie }))}
              className="w-36"
            />
          </div>
          {decompte && decompte.remisesLignes + decompte.remise > 0 && (
            <>
              <p className="flex justify-between text-[var(--encre-douce)]">
                <span>Total avant remise</span>
                <span className="chiffres">{fmt(decompte.brut)} {symboleCourt()}</span>
              </p>
              <p className="flex justify-between text-[var(--encre-douce)]">
                <span>Remises</span>
                <span className="chiffres">− {fmt(decompte.remisesLignes + decompte.remise)} {symboleCourt()}</span>
              </p>
            </>
          )}
          <p className="flex justify-between">
            <span>Total</span>
            <strong className="chiffres">{decompte === null ? "—" : `${fmt(decompte.total)} ${symboleDevise()}`}</strong>
          </p>
        </div>
      </div>
      {typeof lues === "string" && lignes.some((l) => l.designation.trim()) && <p className="text-xs text-alerte-600">{lues}</p>}
      {typeof remiseLue === "string" && <p className="text-xs text-alerte-600">Remise du bon : {remiseLue.charAt(0).toLocaleLowerCase("fr-FR") + remiseLue.slice(1)}</p>}
    </div>
  );
}
