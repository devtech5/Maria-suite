"use client";

import { useState } from "react";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { FormulaireRepliable, Retour, useOperation } from "@/components/ui/operations";
import { Champ, CLASSE_CHAMP } from "@/components/ui/primitives";
import { fmt, fmtTauxBp } from "@/lib/format";
import { modifierDepense, refuserDepense, supprimerDepense } from "@/modules/projets/actions";
import { CATEGORIES_DEPENSE, categorieConnue } from "@/modules/projets/calcul";
import type { DepenseVue } from "@/modules/projets/requetes";
import { symboleCourt, tauxTvaTexte } from "@/lib/reglages";
import { clavierMontant, montantEnSaisie } from "@/lib/saisie-montant";
import { nomTaxe } from "@/lib/pays";

const BOUTON = "rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50";
const MOMENT = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const MOYEN = { especes: "espèces", mobile_money: "mobile money", banque: "banque" } as const;

/**
 * Gestes sur une dépense : afficher ; modifier, annuler, supprimer selon
 * `gestesDepense` — son demandeur tant qu'elle attend, qui administre les
 * dépenses à toute étape. Le serveur revérifie chaque geste.
 */
export function GestesDepense({
  d,
  gestes,
  projets,
  fournisseurs,
}: {
  d: DepenseVue;
  gestes: { modifier: boolean; annuler: boolean; supprimer: boolean };
  projets: { id: string; libelle: string }[];
  fournisseurs: { id: string; nom: string }[];
}) {
  const op = useOperation();
  const [fiche, setFiche] = useState(false);
  const payee = d.statut === "payee";
  return (
    <div className="mt-1.5">
      <div className="flex flex-wrap justify-end gap-1.5">
        <button type="button" onClick={() => setFiche(true)} className={`${BOUTON} border border-[var(--filet)] hover:bg-[var(--surface-creuse)]`}>
          Afficher
        </button>
        {gestes.modifier && (
          <FormulaireRepliable libelle="Modifier" titre={`Modifier la dépense ${d.numero}`} action={modifierDepense} variante="discret" presentation="ample">
            <input type="hidden" name="depenseId" value={d.id} />
            <p className="mb-3 rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-xs text-[var(--encre-douce)]">
              {payee
                ? "Dépense payée : si le montant, la nature, la TVA ou le projet changent, l'écriture du paiement est contrepassée et une nouvelle passée, datées du jour, sur le même compte."
                : d.statut === "approuvee"
                  ? "Dépense approuvée : modifiée par quelqu'un qui ne peut pas l'approuver, elle repasse à l'approbation."
                  : "Dépense en attente d'approbation."}
            </p>
            <div key={`${d.montant}-${d.objet}-${d.categorie}-${d.projetId}-${d.tauxTva}`} className="grid gap-4 sm:grid-cols-2">
              <Champ libelle="Objet de l'achat">
                <input name="objet" required minLength={3} defaultValue={d.objet} className={CLASSE_CHAMP} />
              </Champ>
              <Champ libelle="Nature">
                <select name="categorie" defaultValue={d.categorie} className={CLASSE_CHAMP}>
                  {!categorieConnue(d.categorie) && <option value={d.categorie}>{d.categorie}</option>}
                  {Object.entries(CATEGORIES_DEPENSE).map(([cle, c]) => (
                    <option key={cle} value={cle}>
                      {c.libelle}
                    </option>
                  ))}
                </select>
              </Champ>
              <Champ libelle="Montant TTC">
                <input name="montant" required inputMode={clavierMontant()} defaultValue={montantEnSaisie(d.montant)} className={`${CLASSE_CHAMP} chiffres`} />
              </Champ>
              <Champ libelle="Projet">
                <select name="projetId" defaultValue={d.projetId ?? ""} className={CLASSE_CHAMP}>
                  <option value="">Hors projet (frais généraux)</option>
                  {d.projetId && !projets.some((p) => p.id === d.projetId) && <option value={d.projetId}>{d.projet ?? "Projet actuel"}</option>}
                  {projets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.libelle}
                    </option>
                  ))}
                </select>
              </Champ>
              <Champ libelle="Fournisseur">
                <select name="fournisseurId" defaultValue={d.fournisseurId ?? ""} className={CLASSE_CHAMP}>
                  <option value="">Fournisseur de passage</option>
                  {fournisseurs.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nom}
                    </option>
                  ))}
                </select>
              </Champ>
              <Champ libelle="Nom du fournisseur de passage">
                <input name="fournisseurLibelle" defaultValue={d.fournisseurLibelle ?? ""} className={CLASSE_CHAMP} />
              </Champ>
              <label className="flex items-center gap-2 text-sm sm:col-span-2">
                <input name="avecTva" type="checkbox" defaultChecked={d.tauxTva > 0} />
                Facture normalisée avec {nomTaxe()} {tauxTvaTexte()} % (récupérable)
              </label>
            </div>
          </FormulaireRepliable>
        )}
        {gestes.annuler && (
          <button
            type="button"
            disabled={op.enCours}
            onClick={async () => {
              const motif = await saisir({
                titre: `Annuler la dépense ${d.numero} ?`,
                detail: payee
                  ? "Elle est payée : l'écriture du paiement est contrepassée, datée du jour, et l'argent revient au compte qui a payé. Elle garde son numéro et reste visible, barrée."
                  : "Elle garde son numéro et reste visible, barrée. Elle ne pourra plus être approuvée ni payée.",
                libelle: "Motif de l'annulation",
                placeholder: "Achat abandonné, saisie en double…",
                minimum: 3,
                maximum: 300,
                action: "Annuler la dépense",
              });
              if (motif !== null) op.lancer(() => refuserDepense(d.id, "annulee", motif));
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
              if (
                await confirmer(
                  `Supprimer la dépense ${d.numero} ?${payee ? " Elle est payée : l'écriture du paiement est d'abord contrepassée." : ""} Elle sort de la liste ; son numéro n'est pas réattribué et la console des données peut la restaurer.`,
                )
              ) {
                op.lancer(() => supprimerDepense(d.id));
              }
            }}
            className={`${BOUTON} text-danger-600 hover:bg-danger-50`}
          >
            Supprimer
          </button>
        )}
      </div>
      {op.resultat && <Retour resultat={op.resultat} />}
      <Fenetre ouverte={fiche} titre={`Dépense ${d.numero}`} onFermer={() => setFiche(false)}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 px-5 py-4 text-sm">
          <dt className="text-[var(--encre-faible)]">Objet</dt>
          <dd>{d.objet}</dd>
          <dt className="text-[var(--encre-faible)]">Nature</dt>
          <dd>{categorieConnue(d.categorie) ? CATEGORIES_DEPENSE[d.categorie].libelle : d.categorie}</dd>
          <dt className="text-[var(--encre-faible)]">Projet</dt>
          <dd>{d.projet ?? "Hors projet"}</dd>
          <dt className="text-[var(--encre-faible)]">Fournisseur</dt>
          <dd>{d.fournisseur ?? "—"}</dd>
          <dt className="text-[var(--encre-faible)]">Montant TTC</dt>
          <dd className="chiffres font-semibold">{fmt(d.montant)} {symboleCourt()}{d.tauxTva > 0 ? ` (${nomTaxe()} ${fmtTauxBp(d.tauxTva)} récupérable)` : ""}</dd>
          <dt className="text-[var(--encre-faible)]">Demandée</dt>
          <dd>
            {d.demandeur ?? "—"} · <span className="chiffres">{MOMENT.format(d.demandeeLe)}</span>
          </dd>
          {d.approuveeLe && (
            <>
              <dt className="text-[var(--encre-faible)]">Approuvée</dt>
              <dd>
                {d.approbateur ?? "—"} · <span className="chiffres">{MOMENT.format(d.approuveeLe)}</span>
              </dd>
            </>
          )}
          {d.payeeLe && (
            <>
              <dt className="text-[var(--encre-faible)]">Payée</dt>
              <dd>
                {d.payeur ?? "—"} en {d.moyen ? MOYEN[d.moyen] : "—"} · <span className="chiffres">{MOMENT.format(d.payeeLe)}</span>
                {d.referencePaiement && <span className="chiffres"> · réf. {d.referencePaiement}</span>}
              </dd>
            </>
          )}
          {d.ecriture && (
            <>
              <dt className="text-[var(--encre-faible)]">Écriture</dt>
              <dd className="chiffres">{d.ecriture}</dd>
            </>
          )}
          {d.annulationEcriture && (
            <>
              <dt className="text-[var(--encre-faible)]">Contre-passation</dt>
              <dd className="chiffres">{d.annulationEcriture}</dd>
            </>
          )}
          {d.motif && (
            <>
              <dt className="text-[var(--encre-faible)]">Motif</dt>
              <dd className="text-danger-600">{d.motif}</dd>
            </>
          )}
          <dt className="text-[var(--encre-faible)]">Pièces</dt>
          <dd>{d.preuves}</dd>
        </dl>
        <div className="sticky bottom-0 flex justify-end border-t border-[var(--filet)] bg-[var(--surface)] px-5 py-3">
          <button type="button" onClick={() => setFiche(false)} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700">
            Fermer
          </button>
        </div>
      </Fenetre>
    </div>
  );
}
