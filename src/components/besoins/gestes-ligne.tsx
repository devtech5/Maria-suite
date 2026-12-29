"use client";

import { useState, type ReactNode } from "react";

import { confirmer, saisir } from "@/components/ui/dialogues";
import { Retour, useOperation } from "@/components/ui/operations";
import { CLASSE_CHAMP_COMPACT, Pastille } from "@/components/ui/primitives";
import { annulerLigne, reorienterLigne, traiterLigne } from "@/modules/besoins/actions";
import { LIBELLE_STATUT, MOTIF_MAX, URGENCES } from "@/modules/besoins/regles";
import type { DepartementChoix, LigneVue } from "@/modules/besoins/requetes";

import { TON_STATUT } from "./liste-besoins";

const BOUTON = "h-9 rounded-lg px-3 text-sm font-semibold disabled:opacity-50";
const SECONDAIRE = `${BOUTON} border border-[var(--filet)] hover:bg-[var(--surface-creuse)]`;
const PRINCIPAL = `${BOUTON} bg-marque-600 text-white hover:bg-marque-700`;
const QUAND = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Abidjan" });

function Contenu({ ligne: l, departement }: { ligne: LigneVue; departement?: boolean }) {
  return (
    <div className="min-w-0 flex-1 basis-60">
      <p className="font-medium">
        <span className="chiffres font-bold">{l.quantite} ×</span> {l.designation}
        {l.urgence !== "normale" && (
          <span className="ml-2 align-middle">
            <Pastille ton={l.urgence === "urgente" ? "danger" : "alerte"}>{URGENCES[l.urgence]}</Pastille>
          </span>
        )}
      </p>
      {departement && <p className="text-xs font-semibold text-[var(--encre-faible)]">Pour : {l.departement}</p>}
      {l.motif && <p className="mt-0.5 text-sm text-[var(--encre-douce)]">{l.motif}</p>}
      {l.traiteLe && (
        <p className="mt-1 text-xs text-[var(--encre-faible)]">
          {l.traitePar ?? "Compte supprimé"} · {QUAND.format(l.traiteLe)}
          {l.reponse && <span className="block text-sm text-[var(--encre)]">« {l.reponse} »</span>}
        </p>
      )}
    </div>
  );
}

export function LigneLue({ ligne, children }: { ligne: LigneVue; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <Contenu ligne={ligne} />
      <Pastille ton={TON_STATUT[ligne.statut]}>{LIBELLE_STATUT[ligne.statut]}</Pastille>
      {children}
    </li>
  );
}

export function BoutonAnnuler({ ligne }: { ligne: LigneVue }) {
  const op = useOperation();
  return (
    <div>
      <button
        type="button"
        disabled={op.enCours}
        onClick={async () => (await confirmer(`Annuler le besoin « ${ligne.designation} » ?`)) && op.lancer(() => annulerLigne(ligne.id))}
        className="text-sm font-semibold text-danger-600 hover:underline"
      >
        Annuler
      </button>
      <Retour resultat={op.resultat} />
    </div>
  );
}

/** Une ligne et la réponse du département : accepter, refuser, fournir, ou passer au bon département. */
export function LigneATraiter({ ligne: l, departements, montrerDepartement }: { ligne: LigneVue; departements: DepartementChoix[]; montrerDepartement?: boolean }) {
  const op = useOperation();
  const [oriente, setOriente] = useState(false);
  const [vers, setVers] = useState("");
  const refuser = async () => {
    const motif = await saisir({ titre: `Refuser « ${l.designation} » ?`, libelle: "Pourquoi (le demandeur le lira)", minimum: 3, maximum: MOTIF_MAX, action: "Refuser" });
    if (motif) op.lancer(() => traiterLigne(l.id, "refuser", motif));
  };
  const accepter = async () => {
    const mot = await saisir({ titre: `Accepter « ${l.designation} » ?`, libelle: "Un mot pour le demandeur (facultatif)", placeholder: "Disponible vendredi, à retirer au bureau…", minimum: 0, maximum: MOTIF_MAX, action: "Accepter" });
    if (mot !== null) op.lancer(() => traiterLigne(l.id, "accepter", mot));
  };
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <Contenu ligne={l} departement={montrerDepartement} />
        <div className="actions-ligne flex flex-wrap gap-2">
          {l.statut === "a_traiter" && (
            <button type="button" disabled={op.enCours} onClick={accepter} className={PRINCIPAL}>
              Accepter
            </button>
          )}
          <button type="button" disabled={op.enCours} onClick={() => op.lancer(() => traiterLigne(l.id, "fournir", ""))} className={l.statut === "accepte" ? PRINCIPAL : SECONDAIRE}>
            Fourni
          </button>
          <button type="button" disabled={op.enCours} onClick={refuser} className={`${SECONDAIRE} text-danger-600`}>
            Refuser
          </button>
          {l.statut === "a_traiter" && (
            <button type="button" disabled={op.enCours} aria-expanded={oriente} onClick={() => setOriente((o) => !o)} className={SECONDAIRE}>
              Réorienter
            </button>
          )}
        </div>
      </div>
      {oriente && l.statut === "a_traiter" && (
        <div className="mt-3 flex flex-wrap gap-2 rounded-xl bg-[var(--surface-creuse)] p-3">
          <select value={vers} onChange={(e) => setVers(e.target.value)} aria-label="Département concerné" className={`${CLASSE_CHAMP_COMPACT} min-w-0 flex-1 basis-60`}>
            <option value="">— Le bon département —</option>
            {departements
              .filter((d) => d.id !== l.serviceId)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.libelle}
                </option>
              ))}
          </select>
          <button type="button" disabled={op.enCours || !vers} onClick={() => op.lancer(() => reorienterLigne(l.id, vers))} className={`${PRINCIPAL} h-cible`}>
            Transmettre
          </button>
        </div>
      )}
      <Retour resultat={op.resultat} />
    </li>
  );
}
