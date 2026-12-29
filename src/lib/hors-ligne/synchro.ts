"use client";

/**
 * Synchronisation de l'appareil avec le serveur (navigateur seul).
 *
 * 1. `GET /api/sync/tirer` : le serveur reconnaît le compte, la clé préparée
 *    à la connexion est confirmée, le délai de 72 heures repart ;
 * 2. `POST /api/sync/pousser` : les saisies faites hors ligne partent, dans
 *    l'ordre, par lots ; chacune revient appliquée, refusée ou en conflit ;
 * 3. si quelque chose est passé, l'instantané est relu, puis rangé chiffré.
 *
 * Une seule synchronisation à la fois, tous onglets confondus (Web Locks).
 */

import {
  appareil,
  confirmerConnexion,
  enregistrerInstantane,
  marquerSaisie,
  noterValidation,
  retirerSaisie,
  saisiesLocales,
} from "./base-locale";
import { envoyerBrouillonsEnAttente } from "./brouillons-visite";
import type { Instantane } from "./instantane";
import { EN_TETE_SYNCHRO, LOT_MAX, type ReponseMutation } from "./regles";

export type EtatSynchro = "ok" | "hors_ligne" | "session" | "inactif" | "erreur";

export interface BilanSynchro {
  etat: EtatSynchro;
  envoyees: number;
  refusees: number;
  conflits: number;
  message: string;
}

class Refus extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function appeler<T>(chemin: string, init?: RequestInit): Promise<T> {
  const reponse = await fetch(chemin, {
    ...init,
    cache: "no-store",
    credentials: "same-origin",
    headers: { [EN_TETE_SYNCHRO]: "1", ...(init?.body ? { "Content-Type": "application/json" } : {}) },
  });
  const corps = await reponse.json().catch(() => ({}));
  if (!reponse.ok) throw new Refus(reponse.status, (corps as { message?: string }).message ?? "Le serveur n'a pas répondu.");
  return corps as T;
}

/** Demande au service worker de garder l'écran hors ligne à jour (nouveau déploiement). */
function prechaufferEcran() {
  navigator.serviceWorker?.controller?.postMessage({ type: "prechauffer" });
}

async function executer(): Promise<BilanSynchro> {
  const bilan: BilanSynchro = { etat: "ok", envoyees: 0, refusees: 0, conflits: 0, message: "" };
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { ...bilan, etat: "hors_ligne", message: "Pas de réseau : vos saisies partiront dès son retour." };
  }

  try {
    let inst = await appeler<Instantane>("/api/sync/tirer");
    const pret = await confirmerConnexion(inst.compte.email, inst.compte.userId);
    if (!pret) {
      return { ...bilan, etat: "inactif", message: "Reconnectez-vous une fois sur cet appareil pour l'utiliser hors ligne." };
    }
    await noterValidation();

    const id = await appareil();
    const aEnvoyer = (await saisiesLocales()).filter((s) => s.etat === "a_envoyer");
    for (let i = 0; i < aEnvoyer.length && id; i += LOT_MAX) {
      const lot = aEnvoyer.slice(i, i + LOT_MAX).map((s) => s.mutation);
      const { reponses } = await appeler<{ reponses: ReponseMutation[] }>("/api/sync/pousser", {
        method: "POST",
        body: JSON.stringify({ appareil: id, mutations: lot }),
      });
      for (const r of reponses) {
        if (r.issue === "appliquee") {
          await retirerSaisie(r.id);
          bilan.envoyees += 1;
        } else if (r.issue === "rejetee") {
          await marquerSaisie(r.id, "refusee", r.message);
          bilan.refusees += 1;
        } else if (r.issue === "conflit") {
          await marquerSaisie(r.id, "conflit", r.message);
          bilan.conflits += 1;
        }
      }
    }

    const visites = await envoyerBrouillonsEnAttente();
    bilan.envoyees += visites.envoyes;
    bilan.refusees += visites.refuses;
    bilan.conflits += visites.conflits;

    if (bilan.envoyees + bilan.refusees + bilan.conflits > 0) inst = await appeler<Instantane>("/api/sync/tirer");
    await enregistrerInstantane(inst);
    prechaufferEcran();

    const morceaux = [];
    if (bilan.envoyees) morceaux.push(bilan.envoyees > 1 ? `${bilan.envoyees} saisies envoyées` : "1 saisie envoyée");
    if (bilan.refusees) morceaux.push(bilan.refusees > 1 ? `${bilan.refusees} refusées` : "1 refusée");
    if (bilan.conflits) morceaux.push(bilan.conflits > 1 ? `${bilan.conflits} en conflit` : "1 en conflit");
    bilan.message = morceaux.length ? `${morceaux.join(", ")}. Données à jour.` : "Données à jour.";
    return bilan;
  } catch (erreur) {
    if (erreur instanceof Refus) {
      if (erreur.status === 401) return { ...bilan, etat: "session", message: erreur.message };
      return { ...bilan, etat: "erreur", message: erreur.message };
    }
    // `fetch` qui échoue : pas de réseau, ou serveur injoignable.
    return { ...bilan, etat: "hors_ligne", message: "Le serveur est injoignable : vos saisies restent sur l'appareil." };
  }
}

let enCours: Promise<BilanSynchro> | null = null;

/** Synchronise maintenant. Un second appel pendant la première rend la même promesse. */
export function synchroniser(): Promise<BilanSynchro> {
  if (enCours) return enCours;
  const verrous = typeof navigator !== "undefined" ? navigator.locks : undefined;
  enCours = (verrous ? verrous.request("maria-synchro", () => executer()) : executer()).finally(() => {
    enCours = null;
  });
  return enCours;
}
