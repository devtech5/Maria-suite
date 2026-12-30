"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Fenetre } from "@/components/ui/fenetre";
import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP, CLASSE_CHAMP_COMPACT } from "@/components/ui/primitives";
import { formaterQuantite, type CodeUnite } from "@/lib/quantite";
import { annulerCommande, annulerReception, envoyerCommande, modifierReception, recevoir, supprimerCommande, supprimerReception } from "@/modules/achats/actions";
import { decimaleEnPoint } from "@/lib/saisie-montant";

export function EnvoyerAnnuler({
  commandeId,
  numero,
  envoyable,
  annulable,
  reliquat = false,
  supprimable = false,
}: {
  commandeId: string;
  numero: string;
  envoyable: boolean;
  annulable: boolean;
  /** Commande reçue en partie : l'annuler abandonne le reliquat. */
  reliquat?: boolean;
  supprimable?: boolean;
}) {
  const op = useOperation();
  const routeur = useRouter();
  const [motif, setMotif] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        {envoyable && (
          <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => envoyerCommande(commandeId))} className="h-cible rounded-lg bg-marque-600 px-3.5 text-sm font-semibold text-white disabled:opacity-50">
            Marquer comme envoyée
          </button>
        )}
        {annulable && motif === null && (
          <button type="button" onClick={() => setMotif("")} className="h-cible rounded-lg px-3 text-sm font-semibold text-danger-600 hover:bg-danger-50">
            {reliquat ? "Abandonner le reliquat" : "Annuler la commande"}
          </button>
        )}
        {supprimable && (
          <button
            type="button"
            disabled={op.enCours}
            onClick={async () => {
              if (await confirmer(`Supprimer la commande ${numero} ? Elle sort des listes ; son numéro n'est jamais réattribué.`)) {
                op.lancer(() => supprimerCommande(commandeId), () => routeur.push("/achats"));
              }
            }}
            className="h-cible rounded-lg px-3 text-sm font-semibold text-danger-600 hover:bg-danger-50 disabled:opacity-50"
          >
            Supprimer
          </button>
        )}
      </div>
      <Fenetre ouverte={motif !== null} titre={reliquat ? "Abandonner le reliquat" : "Annuler la commande"} onFermer={() => setMotif(null)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            op.lancer(() => annulerCommande(commandeId, motif ?? ""), () => setMotif(null));
          }}
          className="space-y-4 px-5 py-4"
        >
          {reliquat && (
            <p className="text-sm text-[var(--encre-douce)]">
              La commande est reçue en partie : ce qui reste à livrer est abandonné. Ce qui est reçu reste en stock et ses factures demeurent.
            </p>
          )}
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-[var(--encre-faible)]">Motif de l&apos;annulation</span>
            <input autoFocus value={motif ?? ""} onChange={(e) => setMotif(e.target.value)} className={CLASSE_CHAMP} />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMotif(null)} className="h-cible rounded-lg border border-[var(--filet)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
              Retour
            </button>
            <button type="submit" disabled={op.enCours || (motif ?? "").trim().length < 3} className="h-cible rounded-lg bg-danger-500 px-3.5 text-sm font-semibold text-white disabled:opacity-50">
              Annuler la commande
            </button>
          </div>
        </form>
      </Fenetre>
      {op.resultat && <Retour resultat={op.resultat} />}
    </div>
  );
}

export interface LigneARecevoir {
  id: string;
  designation: string;
  unite: CodeUnite;
  reste: number;
}

/** Bon de réception : on saisit ce qui est réellement arrivé, ligne par ligne. */
export function FormulaireReception({
  commandeId,
  lignes,
  depots,
  depotParDefaut,
  aujourdhui,
}: {
  commandeId: string;
  lignes: LigneARecevoir[];
  depots: { id: string; nom: string }[];
  depotParDefaut: string | null;
  aujourdhui: string;
}) {
  const op = useOperation();
  const [ouvert, setOuvert] = useState(false);
  const [quantites, setQuantites] = useState<Record<string, string>>({});
  const [date, setDate] = useState(aujourdhui);
  const [depotId, setDepotId] = useState(depotParDefaut ?? depots[0]?.id ?? "");
  const [bordereau, setBordereau] = useState("");

  return (
    <>
      <div>
        <button
          type="button"
          onClick={() => {
            setOuvert(true);
            // Par défaut on propose tout le reste : le cas courant est la livraison complète.
            setQuantites(Object.fromEntries(lignes.map((l) => [l.id, String(l.reste / 1000)])));
          }}
          className="h-cible rounded-lg bg-valide-500 px-3.5 text-sm font-semibold text-white"
        >
          Réceptionner
        </button>
        {op.resultat && <Retour resultat={op.resultat} />}
      </div>
      <Fenetre ouverte={ouvert} titre="Bon de réception" presentation="ample" onFermer={() => setOuvert(false)}>
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const converties = Object.fromEntries(
          Object.entries(quantites).map(([id, v]) => [id, Math.round((Number(decimaleEnPoint(v)) || 0) * 1000)]),
        );
        op.lancer(() => recevoir(commandeId, { date, depotId: depotId || null, bordereau: bordereau || null, quantites: converties }), () => setOuvert(false));
      }}
      className="px-5 py-4"
    >
      <div className="mb-3 grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--encre-faible)]">Date</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={CLASSE_CHAMP} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--encre-faible)]">Dépôt</span>
          <select value={depotId} onChange={(e) => setDepotId(e.target.value)} className={CLASSE_CHAMP}>
            {depots.map((d) => (
              <option key={d.id} value={d.id}>
                {d.nom}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-[var(--encre-faible)]">Bordereau du fournisseur</span>
          <input value={bordereau} onChange={(e) => setBordereau(e.target.value)} maxLength={80} className={CLASSE_CHAMP} />
        </label>
      </div>
      <ul className="divide-y divide-[var(--filet)] rounded-lg border border-[var(--filet)]">
        {lignes.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <span className="min-w-0 text-sm">
              {l.designation}
              <span className="chiffres block text-xs text-[var(--encre-faible)]">reste à recevoir : {formaterQuantite(l.reste, l.unite)}</span>
            </span>
            <input
              inputMode="decimal"
              value={quantites[l.id] ?? ""}
              onChange={(e) => setQuantites({ ...quantites, [l.id]: e.target.value })}
              aria-label={`Quantité reçue — ${l.designation}`}
              className={`${CLASSE_CHAMP_COMPACT} chiffres h-9 w-28 text-right`}
            />
          </li>
        ))}
      </ul>
      {op.resultat && <Retour resultat={op.resultat} />}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={() => setOuvert(false)} className="text-sm text-[var(--encre-faible)] hover:underline">
          Annuler
        </button>
        <button type="submit" disabled={op.enCours} className="h-cible rounded-lg bg-valide-500 px-4 text-sm font-semibold text-white disabled:opacity-50">
          {op.enCours ? "Enregistrement…" : "Enregistrer la réception"}
        </button>
      </div>
    </form>
      </Fenetre>
    </>
  );
}

export interface ReceptionAffichee {
  id: string;
  numero: string;
  date: string;
  bordereau: string | null;
  notes: string | null;
  annulee: boolean;
  detail: { ligneCommandeId: string; quantite: number }[];
}

/**
 * Gestes sur une réception : afficher ses lignes ; pour qui administre les
 * réceptions, corriger les quantités, l'annuler (motif) ou la supprimer. Le
 * serveur revérifie : jamais au-delà du commandé, jamais sous le facturé.
 */
export function GestesReception({
  reception,
  lignes,
  gestes,
}: {
  reception: ReceptionAffichee;
  lignes: { id: string; designation: string; unite: CodeUnite; commandee: number }[];
  gestes: { modifier: boolean; annuler: boolean; supprimer: boolean };
}) {
  const op = useOperation();
  const [vue, setVue] = useState<"fiche" | "modifier" | null>(null);
  const recu = new Map(reception.detail.map((d) => [d.ligneCommandeId, d.quantite]));
  const [quantites, setQuantites] = useState<Record<string, string>>({});
  const [date, setDate] = useState(reception.date);
  const [bordereau, setBordereau] = useState(reception.bordereau ?? "");
  const bouton = "rounded-lg px-2 py-0.5 text-xs font-semibold disabled:opacity-50";
  return (
    <span className="ml-2 inline-flex flex-wrap items-center gap-1">
      <button type="button" onClick={() => setVue("fiche")} className={`${bouton} border border-[var(--filet)] hover:bg-[var(--surface-creuse)]`}>
        Afficher
      </button>
      {gestes.modifier && (
        <button
          type="button"
          onClick={() => {
            setQuantites(Object.fromEntries(lignes.map((l) => [l.id, String((recu.get(l.id) ?? 0) / 1000).replace(".", ",")])));
            setDate(reception.date);
            setBordereau(reception.bordereau ?? "");
            setVue("modifier");
          }}
          className={`${bouton} text-marque-600 hover:bg-[var(--surface-creuse)]`}
        >
          Modifier
        </button>
      )}
      {gestes.annuler && (
        <button
          type="button"
          disabled={op.enCours}
          onClick={async () => {
            const motif = await saisir({
              titre: `Annuler la réception ${reception.numero} ?`,
              detail: "La marchandise ressort du stock par mouvements datés du jour et la commande attend de nouveau sa livraison. La réception garde son numéro et reste visible, barrée.",
              libelle: "Motif de l'annulation",
              placeholder: "Réception saisie en double…",
              minimum: 3,
              maximum: 300,
              action: "Annuler la réception",
            });
            if (motif !== null) op.lancer(() => annulerReception(reception.id, motif));
          }}
          className={`${bouton} text-danger-600 hover:bg-danger-50`}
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
                `Supprimer la réception ${reception.numero} ?${reception.annulee ? "" : " Elle est d'abord annulée : la marchandise ressort du stock."} Elle sort de la liste ; son numéro n'est jamais réattribué.`,
              )
            ) {
              op.lancer(() => supprimerReception(reception.id));
            }
          }}
          className={`${bouton} text-danger-600 hover:bg-danger-50`}
        >
          Supprimer
        </button>
      )}
      {op.resultat && <Retour resultat={op.resultat} />}
      <Fenetre ouverte={vue === "fiche"} titre={`Réception ${reception.numero}`} onFermer={() => setVue(null)}>
        <div className="space-y-2 px-5 py-4 text-sm">
          {reception.bordereau && <p>Bordereau du fournisseur : {reception.bordereau}</p>}
          {reception.notes && <p>{reception.notes}</p>}
          <ul className="divide-y divide-[var(--filet)] rounded-lg border border-[var(--filet)]">
            {lignes
              .filter((l) => recu.has(l.id))
              .map((l) => (
                <li key={l.id} className="flex justify-between gap-3 px-3 py-2">
                  <span>{l.designation}</span>
                  <span className="chiffres">{formaterQuantite(recu.get(l.id) ?? 0, l.unite)}</span>
                </li>
              ))}
          </ul>
        </div>
      </Fenetre>
      <Fenetre ouverte={vue === "modifier"} titre={`Corriger la réception ${reception.numero}`} presentation="ample" onFermer={() => setVue(null)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const converties = Object.fromEntries(Object.entries(quantites).map(([id, v]) => [id, Math.round((Number(decimaleEnPoint(v)) || 0) * 1000)]));
            op.lancer(() => modifierReception(reception.id, { date, bordereau: bordereau || null, quantites: converties }), () => setVue(null));
          }}
          className="space-y-3 px-5 py-4"
        >
          <p className="rounded-lg bg-[var(--surface-creuse)] px-3 py-2 text-xs text-[var(--encre-douce)]">
            Saisissez ce qui a réellement été reçu. Chaque écart passe en stock par un mouvement de correction daté du jour. Jamais plus que commandé, jamais
            moins que ce qui est déjà facturé.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[var(--encre-faible)]">Date</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={CLASSE_CHAMP} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[var(--encre-faible)]">Bordereau du fournisseur</span>
              <input value={bordereau} onChange={(e) => setBordereau(e.target.value)} maxLength={80} className={CLASSE_CHAMP} />
            </label>
          </div>
          <ul className="divide-y divide-[var(--filet)] rounded-lg border border-[var(--filet)]">
            {lignes.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 text-sm">
                  {l.designation}
                  <span className="chiffres block text-xs text-[var(--encre-faible)]">commandé : {formaterQuantite(l.commandee, l.unite)}</span>
                </span>
                <input
                  inputMode="decimal"
                  value={quantites[l.id] ?? ""}
                  onChange={(e) => setQuantites({ ...quantites, [l.id]: e.target.value })}
                  aria-label={`Quantité reçue — ${l.designation}`}
                  className={`${CLASSE_CHAMP_COMPACT} chiffres h-9 w-28 text-right`}
                />
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setVue(null)} className="text-sm text-[var(--encre-faible)] hover:underline">
              Fermer
            </button>
            <button type="submit" disabled={op.enCours} className="h-cible rounded-lg bg-marque-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
              {op.enCours ? "Enregistrement…" : "Enregistrer la correction"}
            </button>
          </div>
        </form>
      </Fenetre>
    </span>
  );
}
