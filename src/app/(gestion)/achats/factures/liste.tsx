"use client";

import { useState } from "react";

import { useApercu } from "@/components/ui/apercu";
import { confirmer, saisir } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { Retour, useOperation } from "@/components/ui/operations";
import { Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmt } from "@/lib/format";
import { annulerFacture, ouvrirJustificatifFacture, supprimerFacture } from "@/modules/achats/actions";
import { etatDette, gestesFacture, libelleCompteAchat } from "@/modules/achats/calcul";
import type { FactureVue } from "@/modules/achats/requetes";

import { EditeurFacture } from "../editeur-facture";
import { nouvelleCle, type ArticleAchat, type LigneEditee } from "../lignes";

const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });
const date = (iso: string) => JOUR.format(new Date(`${iso}T00:00:00Z`));

/** Les factures arrivent déjà filtrées : la recherche est celle de la page (`?q=`, `?du=`, `?au=`), faite en base. */
export function ListeFactures({
  factures,
  droits,
  aujourdhui,
  fournisseurs,
  articles,
}: {
  factures: FactureVue[];
  /** `saisir` annule une facture non réglée ; `administrer` modifie, annule même réglée, supprime. */
  droits: { saisir: boolean; administrer: boolean };
  aujourdhui: string;
  fournisseurs: { id: string; nom: string }[];
  articles: ArticleAchat[];
}) {
  const op = useOperation();
  const apercu = useApercu();
  const [fiche, setFiche] = useState<FactureVue | null>(null);

  return (
    <>
      {op.resultat && (
        <div className="mb-3">
          <Retour resultat={op.resultat} />
        </div>
      )}
      <Tableau>
        <thead>
          <tr>
            <Th>Facture</Th>
            <Th>Fournisseur</Th>
            <Th>Date</Th>
            <Th>Échéance</Th>
            <Th aligne="droite">TTC</Th>
            <Th aligne="droite">Reste dû</Th>
            <Th>État</Th>
          </tr>
        </thead>
        <tbody>
          {factures.map((f) => {
            const etat = f.statut === "annulee" ? null : etatDette(f.reste, f.echeance, aujourdhui);
            return (
              <tr key={f.id} className={f.statut === "annulee" ? "opacity-60" : undefined}>
                <Td chiffres fort>
                  {f.numero}
                  <span className="block text-xs font-normal text-[var(--encre-faible)]">
                    n° {f.reference}
                    {f.commande && ` · ${f.commande}`} · {f.ecriture}
                  </span>
                </Td>
                <Td>{f.fournisseur}</Td>
                <Td chiffres>{date(f.dateFacture)}</Td>
                <Td chiffres>
                  <span className={etat === "echue" ? "font-semibold text-danger-600" : ""}>{date(f.echeance)}</span>
                </Td>
                <Td aligne="droite" chiffres fort>{fmt(f.totalTtc)}</Td>
                <Td aligne="droite" chiffres>{f.statut === "annulee" ? "—" : fmt(f.reste)}</Td>
                <Td>
                  <span className="flex flex-wrap items-center gap-1.5">
                    {f.statut === "annulee" ? (
                      <Pastille ton="danger">Annulée</Pastille>
                    ) : etat === "soldee" ? (
                      <Pastille ton="valide">Soldée</Pastille>
                    ) : etat === "echue" ? (
                      <Pastille ton="danger">Échue</Pastille>
                    ) : f.regle > 0 ? (
                      <Pastille ton="alerte">Payée en partie</Pastille>
                    ) : (
                      <Pastille ton="neutre">À payer</Pastille>
                    )}
                    {f.avecJustificatif && (
                      <button
                        type="button"
                        onClick={() => apercu.ouvrir({ titre: `Justificatif ${f.numero} · ${f.fournisseur}`, signer: () => ouvrirJustificatifFacture(f.id) })}
                        className="text-xs font-semibold text-marque-600 hover:underline"
                      >
                        Justificatif
                      </button>
                    )}
                  </span>
                  <GestesFacture
                    f={f}
                    gestes={gestesFacture(f, droits)}
                    afficher={() => setFiche(f)}
                    lancer={op.lancer}
                    enCours={op.enCours}
                    fournisseurs={fournisseurs}
                    articles={articles}
                    aujourdhui={aujourdhui}
                  />
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Tableau>
      {apercu.fenetre}
      <Fenetre ouverte={fiche !== null} titre={fiche ? `Facture ${fiche.numero}` : "Facture"} presentation="ample" onFermer={() => setFiche(null)}>
        {fiche && <FicheFacture f={fiche} />}
        <div className="sticky bottom-0 flex justify-end border-t border-[var(--filet)] bg-[var(--surface)] px-5 py-3">
          <button type="button" onClick={() => setFiche(null)} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white hover:bg-marque-700">
            Fermer
          </button>
        </div>
      </Fenetre>
    </>
  );
}

const BOUTON = "rounded-lg px-2.5 py-1 text-xs font-semibold disabled:opacity-50";

/** Lignes en base vers l'éditeur : millièmes en quantité lisible, points de base en %. */
function versEditees(f: FactureVue): LigneEditee[] {
  return f.lignes.map((l) => ({
    cle: nouvelleCle(),
    articleId: null,
    ligneCommandeId: l.ligneCommandeId,
    designation: l.designation,
    quantite: String(l.quantite / 1000).replace(".", ","),
    prix: String(l.prixUnitaireHt),
    tva: String(l.tauxTva / 100).replace(".", ","),
    compteAchat: l.compteAchat,
  }));
}

/**
 * Gestes sur une facture : afficher ; modifier, annuler, supprimer selon
 * `gestesFacture`. Chaque action revérifie le droit et l'état côté serveur.
 */
function GestesFacture({
  f,
  gestes,
  afficher,
  lancer,
  enCours,
  fournisseurs,
  articles,
  aujourdhui,
}: {
  f: FactureVue;
  gestes: { modifier: boolean; annuler: boolean; supprimer: boolean };
  afficher: () => void;
  lancer: ReturnType<typeof useOperation>["lancer"];
  enCours: boolean;
  fournisseurs: { id: string; nom: string }[];
  articles: ArticleAchat[];
  aujourdhui: string;
}) {
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1">
      <button type="button" onClick={afficher} className={`${BOUTON} border border-[var(--filet)] hover:bg-[var(--surface-creuse)]`}>
        Afficher
      </button>
      {gestes.modifier && (
        <EditeurFacture
          fournisseurs={fournisseurs.some((x) => x.id === f.fournisseurId) ? fournisseurs : [...fournisseurs, { id: f.fournisseurId, nom: f.fournisseur }]}
          fournisseurFixe={f.fournisseurId}
          lignesInitiales={versEditees(f)}
          articles={articles}
          aujourdhui={aujourdhui}
          libelleBouton="Modifier"
          modification={{ id: f.id, numero: f.numero, reference: f.reference, dateFacture: f.dateFacture, echeance: f.echeance, notes: f.notes, regle: f.regle }}
        />
      )}
      {gestes.annuler && (
        <button
          type="button"
          disabled={enCours}
          onClick={async () => {
            const motif = await saisir({
              titre: `Annuler la facture ${f.numero} ?`,
              detail:
                f.regle > 0
                  ? `Elle a reçu ${fmt(f.regle)} F de règlements : ils sont contrepassés avec la facture, datés du jour, et l'argent revient aux comptes qui l'avaient payé. Elle garde son numéro et reste visible, barrée.`
                  : "Son écriture est contrepassée, datée du jour : la dette disparaît du compte du fournisseur. Elle garde son numéro et reste visible, barrée.",
              libelle: "Motif de l'annulation",
              placeholder: "Saisie en double, facture refusée…",
              minimum: 3,
              maximum: 300,
              action: "Annuler la facture",
            });
            if (motif !== null) lancer(() => annulerFacture(f.id, motif));
          }}
          className={`${BOUTON} text-danger-600 hover:bg-danger-50`}
        >
          Annuler
        </button>
      )}
      {gestes.supprimer && (
        <button
          type="button"
          disabled={enCours}
          onClick={async () => {
            if (
              await confirmer(
                `Supprimer la facture ${f.numero} ?${f.statut === "annulee" ? "" : " Son écriture et celles de ses règlements sont d'abord contrepassées."} Elle sort de la liste ; son numéro n'est pas réattribué et la console des données peut la restaurer.`,
              )
            ) {
              lancer(() => supprimerFacture(f.id));
            }
          }}
          className={`${BOUTON} text-danger-600 hover:bg-danger-50`}
        >
          Supprimer
        </button>
      )}
    </span>
  );
}

/** Le détail d'une facture, ouvert par « Afficher ». */
function FicheFacture({ f }: { f: FactureVue }) {
  return (
    <div className="space-y-4 px-5 py-4 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
        <dt className="text-[var(--encre-faible)]">Fournisseur</dt>
        <dd>{f.fournisseur}</dd>
        <dt className="text-[var(--encre-faible)]">N° du fournisseur</dt>
        <dd className="chiffres">{f.reference}</dd>
        {f.commande && (
          <>
            <dt className="text-[var(--encre-faible)]">Commande</dt>
            <dd className="chiffres">{f.commande}</dd>
          </>
        )}
        <dt className="text-[var(--encre-faible)]">Date · échéance</dt>
        <dd className="chiffres">
          {date(f.dateFacture)} · {date(f.echeance)}
        </dd>
        <dt className="text-[var(--encre-faible)]">Écriture</dt>
        <dd className="chiffres">{f.ecriture}</dd>
        {f.annulationEcriture && (
          <>
            <dt className="text-[var(--encre-faible)]">Contre-passation</dt>
            <dd className="chiffres">{f.annulationEcriture}</dd>
          </>
        )}
        {f.motifAnnulation && (
          <>
            <dt className="text-[var(--encre-faible)]">Motif d&apos;annulation</dt>
            <dd className="text-danger-600">{f.motifAnnulation}</dd>
          </>
        )}
        {f.notes && (
          <>
            <dt className="text-[var(--encre-faible)]">Notes</dt>
            <dd>{f.notes}</dd>
          </>
        )}
      </dl>
      <Tableau>
        <thead>
          <tr>
            <Th>Désignation</Th>
            <Th aligne="droite">Quantité</Th>
            <Th aligne="droite">Prix HT</Th>
            <Th aligne="droite">TVA</Th>
            <Th>Compte</Th>
          </tr>
        </thead>
        <tbody>
          {f.lignes.map((l, i) => (
            <tr key={i}>
              <Td>{l.designation}</Td>
              <Td aligne="droite" chiffres>
                {(l.quantite / 1000).toLocaleString("fr-FR")}
              </Td>
              <Td aligne="droite" chiffres>
                {fmt(l.prixUnitaireHt)}
              </Td>
              <Td aligne="droite" chiffres>
                {(l.tauxTva / 100).toLocaleString("fr-FR")} %
              </Td>
              <Td>
                <span className="chiffres">{l.compteAchat}</span> <span className="text-xs text-[var(--encre-faible)]">{libelleCompteAchat(l.compteAchat)}</span>
              </Td>
            </tr>
          ))}
        </tbody>
      </Tableau>
      <p className="chiffres text-right">
        HT {fmt(f.totalHt)} · TVA {fmt(f.totalTva)} · <strong>TTC {fmt(f.totalTtc)} F</strong>
      </p>
      {f.reglements.length > 0 && (
        <div>
          <p className="mb-1 font-semibold">Règlements</p>
          <ul className="space-y-0.5 text-xs text-[var(--encre-douce)]">
            {f.reglements.map((r) => (
              <li key={r.numero} className="chiffres">
                {r.numero} · {date(r.date)} · {fmt(r.montant)} F · {r.compte} · {r.ecriture}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
