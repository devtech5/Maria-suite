"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { Champ, CLASSE_CHAMP, EtatVide, Pastille, type TonPastille } from "@/components/ui/primitives";
import { fmt, fmtDateIso, fmtTauxBp } from "@/lib/format";
import { formaterQuantite, type CodeUnite } from "@/lib/quantite";
import {
  annulerFacture,
  convertirDevis,
  creerAvoirPartiel,
  annulerAvoir,
  annulerDevis,
  corrigerFacture,
  modifierDevis,
  supprimerAvoir,
  supprimerDevis,
  deciderDevis,
  emettrePiece,
  encaisserFacture,
  supprimerBrouillon,
  supprimerFacture,
  type Resultat,
} from "@/modules/facturation/actions";
import { envoyerPiece } from "@/modules/communication/actions";
import { gestesAvoir, gestesDevis, gestesFactureClient, lignesAvoirPartiel, resteDu, totaliserPiece } from "@/modules/facturation/calcul";
import { confirmer, saisir } from "@/components/ui/dialogues";
import { ChoixCompteTresorerie } from "@/components/tresorerie/choix-compte";
import { symboleCourt } from "@/lib/reglages";
import { decimaleEnPoint, clavierMontant, montantEnSaisie, montantOuZero } from "@/lib/saisie-montant";
import type {
  LignePieceVue,
  OptionsPiece,
  PieceListee,
  ReglementVue,
} from "@/modules/facturation/requetes";

import { aCertifier, FnePiece, type SuiviFne } from "./fne-piece";
import { EditeurPiece, type PieceAEditer } from "./editeur-piece";
import { nomTaxe } from "@/lib/pays";

const NATURE = { devis: "Devis", facture: "Facture", avoir: "Avoir" } as const;

type Filtre = "tout" | "devis" | "facture" | "avoir" | "fne";

const ONGLET: Record<Filtre, string> = {
  tout: "Toutes",
  facture: "Factures",
  devis: "Devis",
  avoir: "Avoirs",
  fne: "À certifier",
};

/** Statut tel que le lit l'utilisateur : « payée » se déduit des règlements. */
function etat(piece: PieceListee): { libelle: string; ton: TonPastille } {
  if (piece.statut === "brouillon") return { libelle: "Brouillon", ton: "neutre" };
  if (piece.statut === "annulee") return { libelle: "Annulée", ton: "neutre" };
  if (piece.nature === "devis") {
    if (piece.aRelancer) return { libelle: "À relancer", ton: "alerte" };
    return {
      emise: { libelle: "Envoyé", ton: "marque" as TonPastille },
      acceptee: { libelle: "Accepté", ton: "valide" as TonPastille },
      refusee: { libelle: "Refusé", ton: "danger" as TonPastille },
      convertie: { libelle: "Facturé", ton: "valide" as TonPastille },
    }[piece.statut as "emise" | "acceptee" | "refusee" | "convertie"];
  }
  if (piece.nature === "avoir") return { libelle: "Émis", ton: "marque" };
  const reste = resteDu(piece.netAPayer, piece.regle);
  if (reste === 0) return { libelle: piece.regle === 0 && piece.avoirsPartiels > 0 ? "Soldée par avoir" : "Payée", ton: "valide" };
  if (piece.enRetard) return { libelle: "En retard", ton: "danger" };
  if (piece.regle > 0) return { libelle: "Partiellement payée", ton: "alerte" };
  return { libelle: "À encaisser", ton: "marque" };
}

const MOYENS = [
  { valeur: "especes", libelle: "Espèces" },
  { valeur: "mobile_money", libelle: "Mobile money" },
  { valeur: "banque", libelle: "Virement / chèque" },
] as const;

export function PiecesCommerciales({
  pieces,
  filtrees = false,
  recherche,
  lignes,
  reglements,
  options,
  aujourdHui,
  droits,
  fne,
  ouvrir,
}: {
  /** Pièces à lister, déjà filtrées par la recherche de la page. */
  pieces: PieceListee[];
  /** Vrai si une recherche est posée : une liste vide veut alors dire « aucun résultat ». */
  filtrees?: boolean;
  /** Formulaire de recherche (`?q=`, `?du=`, `?au=`), rendu au-dessus de la liste. */
  recherche?: ReactNode;
  lignes: Record<string, LignePieceVue[]>;
  reglements: Record<string, ReglementVue[]>;
  options: OptionsPiece;
  aujourdHui: string;
  droits: { gerer: boolean; annuler: boolean; encaisser: boolean; envoyer: boolean; administrer: boolean; administrerDevis: boolean; administrerAvoirs: boolean };
  /** Certifications de la DGI. Nul : FNE éteinte, rien ne s'affiche. */
  fne: SuiviFne | null;
  /** Pièce à ouvrir d'emblée, demandée depuis la fiche d'un client. */
  ouvrir?: { nature: "devis" | "facture"; clientId: string };
}) {
  const [filtre, setFiltre] = useState<Filtre>("tout");
  const [selectionId, setSelectionId] = useState<string | null>(pieces[0]?.id ?? null);
  const [edition, setEdition] = useState<PieceAEditer | null>(() =>
    ouvrir
      ? {
          nature: ouvrir.nature,
          clientId: ouvrir.clientId,
          projetId: null,
          datePiece: aujourdHui,
          echeance: null,
          depotId: null,
          notes: null,
          lignes: [],
        }
      : null,
  );
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  /** Facture émise en cours de rectification : l'éditeur émet avoir et facture rectificative. */
  const [rectifiee, setRectifiee] = useState<{ id: string; numero: string; devis: boolean } | null>(null);
  const [enCours, demarrer] = useTransition();
  const routeur = useRouter();

  const visibles = pieces.filter((p) => filtre === "tout" || (filtre === "fne" ? aCertifier(p, fne) : p.nature === filtre));
  const selection = pieces.find((p) => p.id === selectionId) ?? null;

  function agir(action: () => Promise<Resultat>, apres?: (r: Resultat) => void) {
    setMessage(null);
    demarrer(async () => {
      const resultat = await action();
      setMessage({ ok: resultat.ok, texte: resultat.message ?? (resultat.ok ? "Fait." : "") });
      if (resultat.ok) {
        apres?.(resultat);
        routeur.refresh();
      }
    });
  }

  function nouvelle(nature: "devis" | "facture") {
    setMessage(null);
    setEdition({
      nature,
      clientId: "",
      projetId: null,
      datePiece: aujourdHui,
      echeance: null,
      depotId: null,
      notes: null,
      lignes: [],
    });
  }

  if (edition) {
    return (
      <EditeurPiece
        options={options}
        initiale={edition}
        rectification={
          rectifiee
            ? {
                numero: rectifiee.numero,
                devis: rectifiee.devis,
                enregistrer: (b) => (rectifiee.devis ? modifierDevis(rectifiee.id, b) : corrigerFacture(rectifiee.id, b)),
              }
            : undefined
        }
        onAnnuler={() => {
          setEdition(null);
          setRectifiee(null);
        }}
        onTermine={(id, resultat) => {
          setEdition(null);
          setSelectionId(id);
          setMessage({ ok: true, texte: rectifiee ? (resultat.message ?? "Facture rectifiée.") : "Brouillon enregistré. Relisez-le, puis émettez-le." });
          setRectifiee(null);
          routeur.refresh();
        }}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="flex max-w-full gap-1 overflow-x-auto rounded-lg bg-[var(--surface-creuse)] p-1 text-sm">
          {(["tout", "facture", "devis", "avoir", ...(fne ? (["fne"] as const) : [])] as const).map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filtre === f}
              onClick={() => setFiltre(f)}
              className={`shrink-0 rounded-md px-3 py-1.5 font-medium ${
                filtre === f ? "bg-[var(--surface)] shadow-sm" : "text-[var(--encre-douce)]"
              }`}
            >
              {ONGLET[f]}
            </button>
          ))}
        </div>
        {droits.gerer && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => nouvelle("devis")}
              className="h-cible rounded-lg border border-[var(--filet)] px-3.5 text-sm font-medium"
            >
              Nouveau devis
            </button>
            <button
              type="button"
              onClick={() => nouvelle("facture")}
              disabled={options.clients.length === 0}
              className="h-cible rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white hover:bg-marque-700 disabled:opacity-50"
            >
              Nouvelle facture
            </button>
          </div>
        )}
      </div>

      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={`rounded-lg px-3 py-2.5 text-sm font-medium ${
            message.ok ? "bg-valide-50 text-valide-600" : "bg-danger-50 text-danger-600"
          }`}
        >
          {message.texte}
        </p>
      )}

      {recherche}

      {pieces.length === 0 && filtrees ? (
        <EtatVide titre="Aucune pièce ne répond" message="Élargissez la période ou retirez un mot de la recherche." />
      ) : pieces.length === 0 ? (
        <EtatVide
          titre="Aucun devis, aucune facture"
          message={
            options.clients.length === 0
              ? "Créez d'abord un client : une pièce commerciale s'adresse toujours à quelqu'un."
              : "Un devis se prépare en brouillon, s'envoie, puis se convertit en facture. L'émission d'une facture sort le stock et passe l'écriture d'un seul geste."
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]">
          <ul className="h-fit divide-y divide-[var(--filet)] overflow-hidden rounded-xl border border-[var(--filet)] bg-[var(--surface)]">
            {visibles.map((piece) => {
              const e = etat(piece);
              const actif = piece.id === selectionId;
              return (
                <li key={piece.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectionId(piece.id);
                      setMessage(null);
                    }}
                    aria-current={actif ? "true" : undefined}
                    className={`flex w-full items-start justify-between gap-3 px-4 py-3 text-left ${
                      actif ? "bg-[var(--surface-creuse)]" : "hover:bg-[var(--surface-creuse)]"
                    }`}
                  >
                    <span className="min-w-0">
                      <span className="chiffres block text-xs text-[var(--encre-faible)]">
                        {piece.numero ?? `${NATURE[piece.nature]} · brouillon`} ·{" "}
                        {fmtDateIso(piece.datePiece)}
                      </span>
                      <span className="block truncate text-sm font-medium">{piece.clientNom}</span>
                      <span className="mt-1 inline-block">
                        <Pastille ton={e.ton}>{e.libelle}</Pastille>
                      </span>
                    </span>
                    <span className="chiffres shrink-0 text-sm font-semibold">
                      {fmt(piece.totalTtc)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {selection && (
            <DetailPiece
              key={selection.id}
              piece={selection}
              lignes={lignes[selection.id] ?? []}
              reglements={reglements[selection.id] ?? []}
              aujourdHui={aujourdHui}
              droits={droits}
              fne={fne}
              enCours={enCours}
              agir={agir}
              onRectifier={() => {
                const devis = selection.nature === "devis";
                setRectifiee({ id: selection.id, numero: selection.numero ?? "", devis });
                setEdition({
                  nature: devis ? "devis" : "facture",
                  clientId: selection.clientId,
                  projetId: selection.projetId,
                  datePiece: aujourdHui,
                  echeance: selection.echeance && selection.echeance >= aujourdHui ? selection.echeance : null,
                  depotId: selection.depotId,
                  commercialId: selection.commercialId,
                  contactId: selection.contactId,
                  notes: selection.notes,
                  lignes: (lignes[selection.id] ?? []).map((l) => ({
                    articleId: l.articleId,
                    designation: l.designation,
                    quantite: l.quantite,
                    prixUnitaireHt: l.prixUnitaireHt,
                    remise: l.remise,
                  })),
                });
              }}
              onModifier={() =>
                setEdition({
                  id: selection.id,
                  nature: selection.nature === "devis" ? "devis" : "facture",
                  clientId: selection.clientId,
                  projetId: selection.projetId,
                  datePiece: selection.datePiece,
                  echeance: selection.echeance,
                  depotId: selection.depotId,
                  commercialId: selection.commercialId,
                  contactId: selection.contactId,
                  notes: selection.notes,
                  lignes: (lignes[selection.id] ?? []).map((l) => ({
                    articleId: l.articleId,
                    designation: l.designation,
                    quantite: l.quantite,
                    prixUnitaireHt: l.prixUnitaireHt,
                    remise: l.remise,
                  })),
                })
              }
              onSelectionner={setSelectionId}
            />
          )}
        </div>
      )}
    </div>
  );
}

function DetailPiece({
  piece,
  lignes,
  reglements,
  aujourdHui,
  droits,
  fne,
  enCours,
  agir,
  onModifier,
  onRectifier,
  onSelectionner,
}: {
  piece: PieceListee;
  lignes: LignePieceVue[];
  reglements: ReglementVue[];
  aujourdHui: string;
  droits: { gerer: boolean; annuler: boolean; encaisser: boolean; envoyer: boolean; administrer: boolean; administrerDevis: boolean; administrerAvoirs: boolean };
  fne: SuiviFne | null;
  enCours: boolean;
  agir: (action: () => Promise<Resultat>, apres?: (r: Resultat) => void) => void;
  onModifier: () => void;
  /** Facture émise : ouvre l'éditeur en rectification (avoir puis nouvelle facture). */
  onRectifier: () => void;
  onSelectionner: (id: string) => void;
}) {
  const [panneau, setPanneau] = useState<"encaisser" | "annuler" | "envoyer" | "avoir" | null>(null);
  const e = etat(piece);
  const reste = resteDu(piece.netAPayer, piece.regle);
  const parTaux = totaliserPiece(
    lignes.map((l) => ({
      designation: l.designation,
      quantite: l.quantite,
      prixUnitaireHt: l.prixUnitaireHt,
      remise: l.remise,
      tauxTva: l.tauxTva,
      compteVente: l.compteVente,
    })),
  ).parTaux;

  const factureOuverte = piece.nature === "facture" && piece.statut === "emise";
  const gestes = gestesFactureClient(piece, droits);
  const gestesD = gestesDevis(piece, { gerer: droits.gerer, administrer: droits.administrerDevis });
  const gestesA = gestesAvoir(piece, { administrer: droits.administrerAvoirs });

  return (
    <section className="min-w-0 rounded-xl border border-[var(--filet)] bg-[var(--surface)]">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--filet)] p-4">
        <div>
          <p className="chiffres text-xs text-[var(--encre-faible)]">
            {NATURE[piece.nature]} {piece.numero ?? "— brouillon, sans numéro"}
            {piece.origineNumero && ` · issu de ${piece.origineNumero}`}
            {piece.situationNumero && ` · situation ${piece.situationNumero}`}
          </p>
          <h2 className="text-base font-semibold">{piece.clientNom}</h2>
          <p className="chiffres mt-0.5 text-xs text-[var(--encre-douce)]">
            Du {fmtDateIso(piece.datePiece)}
            {piece.echeance &&
              ` · ${piece.nature === "devis" ? "valable jusqu'au" : "échéance"} ${fmtDateIso(piece.echeance)}`}
            {piece.ecritureNumero && ` · écriture ${piece.ecritureNumero}`}
          </p>
        </div>
        <Pastille ton={e.ton}>{e.libelle}</Pastille>
      </header>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="text-left text-xs text-[var(--encre-faible)]">
              <th className="px-4 py-2 font-medium">Désignation</th>
              <th className="px-2 py-2 text-right font-medium">Qté</th>
              <th className="px-2 py-2 text-right font-medium">PU HT</th>
              <th className="px-2 py-2 text-right font-medium">{nomTaxe()}</th>
              <th className="px-4 py-2 text-right font-medium">Montant HT</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--filet)]">
            {lignes.map((l, index) => (
              <tr key={index}>
                <td className="px-4 py-2">
                  {l.designation}
                  {l.remise > 0 && (
                    <span className="block text-xs text-[var(--encre-faible)]">
                      remise {fmt(l.remise)}
                    </span>
                  )}
                </td>
                <td className="chiffres px-2 py-2 text-right">
                  {formaterQuantite(l.quantite, l.unite as CodeUnite)}
                </td>
                <td className="chiffres px-2 py-2 text-right">{fmt(l.prixUnitaireHt)}</td>
                <td className="chiffres px-2 py-2 text-right text-[var(--encre-douce)]">
                  {fmtTauxBp(l.tauxTva)}
                </td>
                <td className="chiffres px-4 py-2 text-right font-medium">{fmt(l.montantHt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <dl className="chiffres ml-auto max-w-xs space-y-1 border-t border-[var(--filet)] p-4 text-sm">
        <div className="flex justify-between">
          <dt>Total HT</dt>
          <dd>{fmt(piece.totalHt)}</dd>
        </div>
        {parTaux.map((t) => (
          <div key={t.tauxTva} className="flex justify-between text-[var(--encre-douce)]">
            <dt>{nomTaxe()} {fmtTauxBp(t.tauxTva)} sur {fmt(t.base)}</dt>
            <dd>{fmt(t.tva)}</dd>
          </div>
        ))}
        <div className="flex justify-between border-t border-[var(--filet)] pt-1 text-base font-bold">
          <dt>Total TTC</dt>
          <dd>{fmt(piece.totalTtc)} {symboleCourt()}</dd>
        </div>
        {piece.retenueGarantie > 0 && (
          <div className="flex justify-between text-[var(--encre-douce)]">
            <dt>Retenue de garantie</dt>
            <dd>−{fmt(piece.retenueGarantie)}</dd>
          </div>
        )}
        {piece.avanceImputee > 0 && (
          <div className="flex justify-between text-[var(--encre-douce)]">
            <dt>Remboursement de l&apos;avance</dt>
            <dd>−{fmt(piece.avanceImputee)}</dd>
          </div>
        )}
        {piece.avoirsPartiels > 0 && (
          <div className="flex justify-between text-[var(--encre-douce)]">
            <dt>Avoirs déduits</dt>
            <dd>−{fmt(piece.avoirsPartiels)}</dd>
          </div>
        )}
        {piece.netAPayer !== piece.totalTtc && (
          <div className="flex justify-between font-semibold">
            <dt>Net à payer</dt>
            <dd>{fmt(piece.netAPayer)} {symboleCourt()}</dd>
          </div>
        )}
        {piece.nature === "facture" && piece.statut === "emise" && (
          <>
            {reglements.map((r) => (
              <div key={r.numero} className="flex justify-between text-xs text-[var(--encre-douce)]">
                <dt>
                  {r.numero} · {fmtDateIso(r.date)}
                </dt>
                <dd>−{fmt(r.montant)}</dd>
              </div>
            ))}
            <div className={`flex justify-between font-semibold ${reste > 0 ? "text-alerte-600" : "text-valide-600"}`}>
              <dt>Reste dû</dt>
              <dd>{fmt(reste)} {symboleCourt()}</dd>
            </div>
          </>
        )}
      </dl>

      {/* ------------------------------------------------------- actions */}
      <div className="flex flex-wrap gap-2 border-t border-[var(--filet)] p-4">
        {piece.statut === "brouillon" && droits.gerer && (
          <>
            <BoutonAction principal disabled={enCours} onClick={() => agir(() => emettrePiece(piece.id))}>
              {piece.nature === "devis" ? "Émettre le devis" : "Émettre la facture"}
            </BoutonAction>
            <BoutonAction disabled={enCours} onClick={onModifier}>
              Modifier
            </BoutonAction>
            <BoutonAction
              danger
              disabled={enCours}
              onClick={() => agir(() => supprimerBrouillon(piece.id))}
            >
              Supprimer
            </BoutonAction>
          </>
        )}

        {piece.nature === "devis" && piece.statut === "emise" && droits.gerer && (
          <>
            <BoutonAction disabled={enCours} onClick={() => agir(() => deciderDevis(piece.id, "acceptee"))}>
              Accepté par le client
            </BoutonAction>
            <BoutonAction danger disabled={enCours} onClick={() => agir(() => deciderDevis(piece.id, "refusee"))}>
              Refusé
            </BoutonAction>
          </>
        )}

        {piece.nature === "devis" &&
          (piece.statut === "emise" || piece.statut === "acceptee") &&
          droits.gerer && (
            <BoutonAction
              principal
              disabled={enCours}
              onClick={() =>
                agir(
                  () => convertirDevis(piece.id),
                  (r) => r.ok && r.id && onSelectionner(r.id),
                )
              }
            >
              Convertir en facture
            </BoutonAction>
          )}

        {factureOuverte && reste > 0 && droits.encaisser && (
          <BoutonAction principal disabled={enCours} onClick={() => setPanneau("encaisser")}>
            Encaisser
          </BoutonAction>
        )}

        {((gestes.modifier && !piece.situationNumero) || gestesD.modifier) && (
          <BoutonAction disabled={enCours} onClick={onRectifier}>
            Modifier
          </BoutonAction>
        )}

        {gestesA.annuler && (
          <BoutonAction
            danger
            disabled={enCours}
            onClick={async () => {
              const motif = await saisir({
                titre: `Annuler l'avoir ${piece.numero} ?`,
                detail:
                  "Son écriture est contrepassée et son retour en stock défait, datés du jour. Son montant redevient dû sur la facture. S'il annulait la facture entière, elle redevient émise ; les règlements contrepassés à ce moment-là se ressaisissent.",
                libelle: "Motif de l'annulation",
                placeholder: "Avoir émis par erreur…",
                minimum: 3,
                maximum: 300,
                action: "Annuler l'avoir",
              });
              if (motif !== null) agir(() => annulerAvoir(piece.id, motif));
            }}
          >
            Annuler l&apos;avoir
          </BoutonAction>
        )}

        {gestesA.supprimer && (
          <BoutonAction
            danger
            disabled={enCours}
            onClick={async () => {
              if (
                await confirmer(
                  `Supprimer l'avoir ${piece.numero} ?${piece.statut === "emise" ? " Il est d'abord annulé : son montant redevient dû sur la facture." : ""} Il sort des listes ; son numéro n'est jamais réattribué.`,
                )
              ) {
                agir(() => supprimerAvoir(piece.id));
              }
            }}
          >
            Supprimer
          </BoutonAction>
        )}

        {gestesD.annuler && (
          <BoutonAction
            danger
            disabled={enCours}
            onClick={async () => {
              const motif = await saisir({
                titre: `Annuler le devis ${piece.numero} ?`,
                detail: "Il garde son numéro, reste visible, barré, et ne pourra plus être converti en facture.",
                libelle: "Motif de l'annulation",
                placeholder: "Client injoignable, offre retirée…",
                minimum: 3,
                maximum: 300,
                action: "Annuler le devis",
              });
              if (motif !== null) agir(() => annulerDevis(piece.id, motif));
            }}
          >
            Annuler le devis
          </BoutonAction>
        )}

        {gestesD.supprimer && (
          <BoutonAction
            danger
            disabled={enCours}
            onClick={async () => {
              if (await confirmer(`Supprimer le devis ${piece.numero} ? Il sort des listes ; son numéro n'est jamais réattribué.`)) {
                agir(() => supprimerDevis(piece.id));
              }
            }}
          >
            Supprimer
          </BoutonAction>
        )}

        {gestes.avoirPartiel && (
          <BoutonAction disabled={enCours} onClick={() => setPanneau("avoir")}>
            Avoir partiel
          </BoutonAction>
        )}

        {gestes.annuler && (
          <BoutonAction danger disabled={enCours} onClick={() => setPanneau("annuler")}>
            Annuler par avoir
          </BoutonAction>
        )}

        {gestes.supprimer && (
          <BoutonAction
            danger
            disabled={enCours}
            onClick={async () => {
              if (
                await confirmer(
                  `Supprimer la facture ${piece.numero} ?${piece.statut === "emise" ? ` Elle est d'abord annulée par un avoir${piece.regle > 0 ? ", et ses règlements contrepassés" : ""}.` : ""} La facture et son avoir sortent des listes ; leurs numéros ne sont jamais réattribués et leurs écritures restent au journal.`,
                )
              ) {
                agir(() => supprimerFacture(piece.id));
              }
            }}
          >
            Supprimer
          </BoutonAction>
        )}

        {piece.numero && piece.statut !== "annulee" && droits.envoyer && (
          <BoutonAction disabled={enCours} onClick={() => setPanneau("envoyer")}>
            {piece.enRetard || piece.aRelancer ? "Relancer le client" : "Envoyer au client"}
          </BoutonAction>
        )}

        {piece.numero && (
          <a
            href={`/imprimer/piece/${piece.id}`}
            target="_blank"
            rel="noopener"
            className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] px-3.5 text-sm font-medium"
          >
            Imprimer
          </a>
        )}
      </div>

      {fne && <FnePiece piece={piece} fne={fne} gerer={droits.gerer} />}

      {panneau === "encaisser" && (
        <FormulaireEncaissement
          pieceId={piece.id}
          reste={reste}
          aujourdHui={aujourdHui}
          enCours={enCours}
          onFermer={() => setPanneau(null)}
          agir={agir}
        />
      )}

      {panneau === "envoyer" && (
        <FormulaireEnvoiClient
          pieceId={piece.id}
          relance={piece.enRetard || piece.aRelancer}
          enCours={enCours}
          onFermer={() => setPanneau(null)}
          agir={agir}
        />
      )}

      {panneau === "avoir" && <FormulaireAvoirPartiel piece={piece} lignes={lignes} reste={reste} enCours={enCours} onFermer={() => setPanneau(null)} agir={agir} />}

      {panneau === "annuler" && (
        <FormulaireAnnulation
          pieceId={piece.id}
          numero={piece.numero ?? ""}
          regle={piece.regle}
          enCours={enCours}
          onFermer={() => setPanneau(null)}
          agir={agir}
        />
      )}
    </section>
  );
}

function BoutonAction({
  children,
  onClick,
  disabled,
  principal,
  danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  principal?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`h-cible rounded-lg px-3.5 text-sm font-semibold disabled:opacity-50 ${
        principal
          ? "bg-marque-600 text-white hover:bg-marque-700"
          : danger
            ? "border border-[var(--filet)] text-danger-600 hover:bg-danger-50"
            : "border border-[var(--filet)] hover:bg-[var(--surface-creuse)]"
      }`}
    >
      {children}
    </button>
  );
}

function FormulaireEncaissement({
  pieceId,
  reste,
  aujourdHui,
  enCours,
  onFermer,
  agir,
}: {
  pieceId: string;
  reste: number;
  aujourdHui: string;
  enCours: boolean;
  onFermer: () => void;
  agir: (action: () => Promise<Resultat>, apres?: (r: Resultat) => void) => void;
}) {
  const [montant, setMontant] = useState(montantEnSaisie(reste));
  const [moyen, setMoyen] = useState<(typeof MOYENS)[number]["valeur"]>("especes");
  const [date, setDate] = useState(aujourdHui);
  const [reference, setReference] = useState("");
  const [compteId, setCompteId] = useState("");

  return (
    <div className="grid gap-3 border-t border-[var(--filet)] bg-[var(--surface-creuse)] p-4 sm:grid-cols-2 lg:grid-cols-4">
      <Champ libelle="Montant reçu" precision={`Reste dû : ${fmt(reste)} ${symboleCourt()}`}>
        <input
          value={montant}
          onChange={(e) => setMontant(e.target.value)}
          inputMode={clavierMontant()}
          className={`${CLASSE_CHAMP} chiffres`}
        />
      </Champ>
      <Champ libelle="Moyen">
        <select
          value={moyen}
          onChange={(e) => setMoyen(e.target.value as typeof moyen)}
          className={CLASSE_CHAMP}
        >
          {MOYENS.map((m) => (
            <option key={m.valeur} value={m.valeur}>
              {m.libelle}
            </option>
          ))}
        </select>
      </Champ>
      <Champ libelle="Date">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${CLASSE_CHAMP} chiffres`} />
      </Champ>
      <Champ libelle="Référence" precision="N° de transaction, de chèque…">
        <input value={reference} onChange={(e) => setReference(e.target.value)} className={CLASSE_CHAMP} />
      </Champ>
      <div className="sm:col-span-2 lg:col-span-4">
        <ChoixCompteTresorerie moyen={moyen} valeur={compteId} onChange={setCompteId} libelle="Compte qui reçoit" />
      </div>
      <div className="flex gap-3 sm:col-span-2 lg:col-span-4">
        <button
          type="button"
          disabled={enCours}
          onClick={() =>
            agir(
              () =>
                encaisserFacture({
                  pieceId,
                  montant: montantOuZero(montant),
                  moyen,
                  date,
                  reference: reference.trim() || null,
                  compteTresorerieId: compteId || null,
                }),
              () => onFermer(),
            )
          }
          className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          Enregistrer le règlement
        </button>
        <button type="button" onClick={onFermer} className="text-sm text-[var(--encre-faible)] hover:underline">
          Annuler
        </button>
      </div>
    </div>
  );
}

/** Quantité saisie (« 2,5 ») en millièmes ; vide vaut zéro, illisible vaut null. */
function lireQuantite(saisie: string): number | null {
  const s = decimaleEnPoint(saisie.trim());
  if (s === "") return 0;
  return /^\d{1,9}(\.\d{1,3})?$/.test(s) ? Math.round(Number(s) * 1000) : null;
}

/**
 * Avoir partiel : le client rend une partie, la facture reste due pour le
 * reste. L'aperçu applique la règle du serveur, qui revérifie tout.
 */
function FormulaireAvoirPartiel({
  piece,
  lignes,
  reste,
  enCours,
  onFermer,
  agir,
}: {
  piece: PieceListee;
  lignes: LignePieceVue[];
  reste: number;
  enCours: boolean;
  onFermer: () => void;
  agir: (action: () => Promise<Resultat>, apres?: (r: Resultat) => void) => void;
}) {
  const [saisies, setSaisies] = useState<Record<string, string>>({});
  const [motif, setMotif] = useState("");
  const demandes = lignes.map((l) => ({ ligneId: l.id, quantite: lireQuantite(saisies[l.id] ?? "") }));
  const trop = lignes.some((l, i) => (demandes[i].quantite ?? 0) > l.quantite - l.repris);
  const illisible = demandes.some((d) => d.quantite === null);
  const lisibles = demandes.map((d) => ({ ligneId: d.ligneId, quantite: d.quantite ?? 0 }));
  const montant =
    trop || illisible || lisibles.every((d) => d.quantite === 0)
      ? 0
      : totaliserPiece(lignesAvoirPartiel(lignes, new Map(lignes.map((l) => [l.id, l.repris])), lisibles).map((r) => ({ ...r.ligne, quantite: r.quantite, remise: r.remise }))).totalTtc;
  // Deux francs d'arrondi de TVA, comme au serveur.
  const depasse = montant > reste + 2;

  return (
    <div className="space-y-3 border-t border-[var(--filet)] bg-[var(--surface-creuse)] p-4">
      <p className="text-sm text-[var(--encre-douce)]">
        Indiquez ce que le client rend. Un avoir est émis pour cette part, la marchandise suivie revient en stock, et la facture {piece.numero} reste due pour le reste.
      </p>
      <ul className="divide-y divide-[var(--filet)] rounded-lg border border-[var(--filet)] bg-[var(--surface)]">
        {lignes.map((l) => {
          const possible = l.quantite - l.repris;
          return (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                {l.designation}
                <span className="chiffres block text-xs text-[var(--encre-faible)]">
                  Facturé {formaterQuantite(l.quantite, l.unite as CodeUnite)}
                  {l.repris > 0 && `, déjà repris ${formaterQuantite(l.repris, l.unite as CodeUnite)}`}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span className="w-24">
                  <input
                    inputMode="decimal"
                    value={saisies[l.id] ?? ""}
                    disabled={possible === 0}
                    onChange={(e) => setSaisies((s) => ({ ...s, [l.id]: e.target.value }))}
                    placeholder="0"
                    aria-label={`Quantité reprise : ${l.designation}`}
                    className={`${CLASSE_CHAMP} chiffres text-right`}
                  />
                </span>
                <button
                  type="button"
                  disabled={possible === 0}
                  onClick={() => setSaisies((s) => ({ ...s, [l.id]: String(possible / 1000).replace(".", ",") }))}
                  className="text-xs font-semibold text-marque-600 hover:underline disabled:opacity-40"
                >
                  Tout
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <input
        value={motif}
        onChange={(e) => setMotif(e.target.value)}
        maxLength={300}
        placeholder="Motif : deux sacs rendus, marchandise abîmée…"
        aria-label="Motif de l'avoir"
        className={CLASSE_CHAMP}
      />
      <p role="status" className={`chiffres text-sm ${trop || illisible || depasse ? "text-danger-600" : ""}`}>
        {illisible
          ? "Une quantité est illisible."
          : trop
            ? "Un avoir ne reprend pas plus que ce qui a été facturé."
            : depasse
              ? `Avoir de ${fmt(montant)} ${symboleCourt()} : il dépasse le reste dû (${fmt(reste)} ${symboleCourt()}). Cette part est déjà payée.`
              : montant > 0
                ? `Avoir de ${fmt(montant)} ${symboleCourt()} TTC. Reste dû après l'avoir : ${fmt(Math.max(0, reste - montant))} ${symboleCourt()}.`
                : `Reste dû aujourd'hui : ${fmt(reste)} ${symboleCourt()}.`}
      </p>
      <div className="flex gap-3">
        <button
          type="button"
          disabled={enCours || montant === 0 || depasse || motif.trim().length < 3}
          onClick={() => agir(() => creerAvoirPartiel(piece.id, { motif, lignes: lisibles.filter((d) => d.quantite > 0) }), (r) => r.ok && onFermer())}
          className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          Émettre l&apos;avoir partiel
        </button>
        <button type="button" onClick={onFermer} className="text-sm text-[var(--encre-faible)] hover:underline">
          Annuler
        </button>
      </div>
    </div>
  );
}

function FormulaireAnnulation({
  pieceId,
  numero,
  regle,
  enCours,
  onFermer,
  agir,
}: {
  pieceId: string;
  numero: string;
  regle: number;
  enCours: boolean;
  onFermer: () => void;
  agir: (action: () => Promise<Resultat>, apres?: (r: Resultat) => void) => void;
}) {
  const [motif, setMotif] = useState("");

  return (
    <div className="space-y-3 border-t border-[var(--filet)] bg-[var(--surface-creuse)] p-4">
      <p className="text-sm text-[var(--encre-douce)]">
        Un avoir du même montant sera émis : il reprend la marchandise en stock et
        contrepasse l&apos;écriture. La facture {numero} restera visible, marquée annulée.
        {regle > 0 && ` Elle a reçu ${fmt(regle)} ${symboleCourt()} : ces règlements sont contrepassés, datés du jour — l'argent est à rendre au client.`}
      </p>
      <input
        value={motif}
        onChange={(e) => setMotif(e.target.value)}
        placeholder="Motif : erreur de prix, marchandise refusée…"
        aria-label="Motif de l'annulation"
        className={CLASSE_CHAMP}
      />
      <div className="flex gap-3">
        <button
          type="button"
          disabled={enCours || motif.trim().length < 3}
          onClick={() => agir(() => annulerFacture(pieceId, motif), () => onFermer())}
          className="h-cible rounded-lg bg-danger-500 px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          Émettre l&apos;avoir
        </button>
        <button type="button" onClick={onFermer} className="text-sm text-[var(--encre-faible)] hover:underline">
          Annuler
        </button>
      </div>
    </div>
  );
}

/**
 * Envoi de la pièce au client, ou relance d'une facture échue : par e-mail ou
 * WhatsApp, au contact de la pièce ou au client, sauf adresse saisie. Le
 * message porte un lien qui ouvre la pièce sans compte.
 */
function FormulaireEnvoiClient({
  pieceId,
  relance,
  enCours,
  onFermer,
  agir,
}: {
  pieceId: string;
  relance: boolean;
  enCours: boolean;
  onFermer: () => void;
  agir: (action: () => Promise<Resultat>, apres?: (r: Resultat) => void) => void;
}) {
  const [canal, setCanal] = useState<"email" | "whatsapp">("email");
  const [adresse, setAdresse] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        agir(
          () => envoyerPiece(pieceId, canal, relance ? "relance" : "envoi", adresse || undefined),
          (r) => r.ok && onFermer(),
        );
      }}
      className="mt-4 space-y-3 rounded-xl border border-[var(--filet)] bg-[var(--surface-creuse)] p-3"
    >
      <p className="text-sm font-semibold">{relance ? "Relancer le client" : "Envoyer au client"}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Champ libelle="Canal">
          <select value={canal} onChange={(e) => setCanal(e.target.value as "email" | "whatsapp")} className={CLASSE_CHAMP}>
            <option value="email">E-mail</option>
            <option value="whatsapp">WhatsApp</option>
          </select>
        </Champ>
        <Champ libelle={canal === "email" ? "Adresse (facultatif)" : "Numéro (facultatif)"} precision="Vide : celle du contact de la pièce, ou du client.">
          <input value={adresse} onChange={(e) => setAdresse(e.target.value)} className={CLASSE_CHAMP} inputMode={canal === "email" ? "email" : "tel"} />
        </Champ>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onFermer} className="h-cible rounded-lg px-3 text-sm text-[var(--encre-douce)] hover:underline">
          Fermer
        </button>
        <button type="submit" disabled={enCours} className="h-cible rounded-lg bg-marque-500 px-4 text-sm font-semibold text-white disabled:opacity-50">
          {enCours ? "Envoi…" : relance ? "Envoyer la relance" : "Envoyer"}
        </button>
      </div>
    </form>
  );
}
