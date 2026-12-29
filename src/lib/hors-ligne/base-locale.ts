"use client";

/**
 * Base locale de l'appareil, pour le hors ligne (IndexedDB, navigateur seul).
 *
 * UN seul compte à la fois sur l'appareil : quand un autre compte se
 * connecte, tout ce que le précédent avait laissé est effacé. Tout est
 * chiffré (`chiffrement.ts`) : l'instantané comme la file d'envoi. Seuls
 * restent en clair l'adresse du compte, l'enveloppe de la clé et l'état de
 * chaque saisie (à envoyer, refusée, en conflit), pour les compter sans
 * mot de passe.
 *
 * Cycle de vie de la clé de données :
 * 1. à la connexion, `preparerConnexion` ouvre (ou crée) le coffre avec le
 *    mot de passe tapé, et range la clé « en attente » ;
 * 2. la coque, une fois la session vérifiée par le serveur, la confirme
 *    (`confirmerConnexion`) : elle devient la clé « ouverte » ;
 * 3. sans activité depuis 30 minutes, ou après 72 heures sans contact avec le
 *    serveur, elle ne s'utilise plus : le mot de passe est redemandé, ou le
 *    réseau exigé (`regles.ts`) ;
 * 4. la déconnexion efface TOUT (`effacerTout`).
 */

import { newId } from "@/lib/ids";

import { chiffrer, creerCoffre, dechiffrer, ouvrirCoffre, reenvelopper, type Chiffre, type Coffre } from "./chiffrement";
import { compteursBrouillons, viderBrouillons } from "./depot-brouillons";
import type { Instantane } from "./instantane";
import { deverrouillageExige, horsLigneEchu, type Mutation } from "./regles";

const BASE = "maria-hors-ligne";
const VERSION = 1;
const META = "meta";
const FILE = "file";
/** Une connexion préparée mais jamais confirmée ne vaut plus rien après ce délai. */
const ATTENTE_MAX_MS = 10 * 60_000;
/** Mots de passe faux de suite, hors ligne, avant l'effacement de l'appareil. */
export const ESSAIS_MAX = 10;

interface EnregCoffre extends Coffre {
  cle: "coffre";
  email: string;
  userId: string;
  appareil: string;
  derniereValidation: number;
  echecs: number;
}
interface EnregOuverte {
  cle: "ouverte";
  cleDonnees: CryptoKey;
  derniereActivite: number;
}
interface EnregAttente {
  cle: "attente";
  email: string;
  cleDonnees: CryptoKey;
  nouveau: Coffre | null;
  prepareLe: number;
}
interface EnregInstantane extends Chiffre {
  cle: "instantane";
}

export type EtatSaisie = "a_envoyer" | "refusee" | "conflit";

interface EnregSaisie extends Chiffre {
  id: string;
  rang: number;
  etat: EtatSaisie;
  message: string;
}

export interface SaisieLocale {
  mutation: Mutation;
  etat: EtatSaisie;
  message: string;
}

const disponible = () => typeof indexedDB !== "undefined" && Boolean(globalThis.crypto?.subtle);
const normaliser = (email: string) => email.trim().toLowerCase();

let connexion: Promise<IDBDatabase> | null = null;

function ouvrir(): Promise<IDBDatabase> {
  if (connexion) return connexion;
  connexion = new Promise((resoudre, rejeter) => {
    const r = indexedDB.open(BASE, VERSION);
    r.onupgradeneeded = () => {
      const b = r.result;
      if (!b.objectStoreNames.contains(META)) b.createObjectStore(META, { keyPath: "cle" });
      if (!b.objectStoreNames.contains(FILE)) b.createObjectStore(FILE, { keyPath: "id" });
    };
    r.onsuccess = () => resoudre(r.result);
    r.onerror = () => {
      connexion = null;
      rejeter(r.error);
    };
  });
  return connexion;
}

function promesse<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resoudre, rejeter) => {
    r.onsuccess = () => resoudre(r.result);
    r.onerror = () => rejeter(r.error);
  });
}

async function lire<T>(store: string, cle: string): Promise<T | undefined> {
  const b = await ouvrir();
  return promesse(b.transaction(store, "readonly").objectStore(store).get(cle)) as Promise<T | undefined>;
}
async function ecrire(store: string, valeur: unknown): Promise<void> {
  const b = await ouvrir();
  await promesse(b.transaction(store, "readwrite").objectStore(store).put(valeur));
}
async function retirerCle(store: string, cle: string): Promise<void> {
  const b = await ouvrir();
  await promesse(b.transaction(store, "readwrite").objectStore(store).delete(cle));
}
async function tout<T>(store: string): Promise<T[]> {
  const b = await ouvrir();
  return promesse(b.transaction(store, "readonly").objectStore(store).getAll()) as Promise<T[]>;
}
async function vider(store: string): Promise<void> {
  const b = await ouvrir();
  await promesse(b.transaction(store, "readwrite").objectStore(store).clear());
}

/** Prévient les autres écrans ouverts (bandeau, écran hors ligne) qu'il y a du nouveau. */
export const EVENEMENT = "maria-hors-ligne";
export function signaler() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENEMENT));
}

// ------------------------------------------------------------------ coffre

/**
 * À l'envoi du formulaire de connexion, avant la réponse du serveur. Ne jette
 * jamais : le hors ligne ne doit pas empêcher de se connecter.
 */
let preparation: Promise<void> | null = null;

export function preparerConnexion(email: string, motDePasse: string): Promise<void> {
  // La réponse du serveur peut arriver avant la fin du calcul : la coque
  // attend cette promesse avant de confirmer (même page, navigation douce).
  preparation = preparer(email, motDePasse);
  return preparation;
}

async function preparer(email: string, motDePasse: string): Promise<void> {
  if (!disponible() || !email || !motDePasse) return;
  try {
    const adresse = normaliser(email);
    const coffre = await lire<EnregCoffre>(META, "coffre");
    let attente: EnregAttente | null = null;
    if (coffre && coffre.email === adresse) {
      const cle = await ouvrirCoffre(coffre, motDePasse);
      if (cle) attente = { cle: "attente", email: adresse, cleDonnees: cle, nouveau: null, prepareLe: Date.now() };
    }
    if (!attente) {
      // Premier passage, autre compte ou mot de passe changé depuis : nouveau
      // coffre, installé seulement si le serveur confirme la connexion.
      const { coffre: nouveau, cle } = await creerCoffre(motDePasse);
      attente = { cle: "attente", email: adresse, cleDonnees: cle, nouveau, prepareLe: Date.now() };
    }
    await ecrire(META, attente);
  } catch {
    // Navigation privée, quota plein : l'application marche en ligne sans.
  }
}

/**
 * Appelé par la coque quand le serveur a reconnu la session de `email`.
 * Installe la clé préparée à la connexion ; efface les données d'un autre
 * compte. Rend vrai si l'appareil est prêt pour le hors ligne.
 */
export async function confirmerConnexion(email: string, userId: string): Promise<boolean> {
  if (!disponible()) return false;
  if (preparation) await preparation;
  const adresse = normaliser(email);
  const [coffre, attente] = await Promise.all([lire<EnregCoffre>(META, "coffre"), lire<EnregAttente>(META, "attente")]);

  if (attente && (attente.email !== adresse || Date.now() - attente.prepareLe > ATTENTE_MAX_MS)) {
    await retirerCle(META, "attente");
  } else if (attente) {
    if (attente.nouveau || !coffre || coffre.email !== adresse) {
      await effacerTout();
      const nouveau = attente.nouveau;
      if (!nouveau) return false;
      await ecrire(META, {
        cle: "coffre",
        email: adresse,
        userId,
        appareil: coffre?.appareil ?? newId(),
        derniereValidation: Date.now(),
        echecs: 0,
        ...nouveau,
      } satisfies EnregCoffre);
    }
    await ecrire(META, { cle: "ouverte", cleDonnees: attente.cleDonnees, derniereActivite: Date.now() } satisfies EnregOuverte);
    await retirerCle(META, "attente");
    signaler();
    return true;
  }

  // Aucune connexion préparée : un coffre d'un autre compte ne reste pas ici.
  if (coffre && (coffre.email !== adresse || coffre.userId !== userId)) {
    await effacerTout();
    signaler();
    return false;
  }
  return Boolean(coffre && (await lire<EnregOuverte>(META, "ouverte")));
}

interface EnregChangement {
  cle: "changement";
  coffre: Coffre;
  prepareLe: number;
}

/**
 * Changement de mot de passe (compte déjà en place) : la clé de données est
 * ré-enveloppée par le nouveau mot de passe, sans rien perdre. Préparé à
 * l'envoi du formulaire, appliqué seulement si le serveur accepte
 * (`appliquerChangement`).
 */
export async function preparerChangement(ancien: string, nouveau: string): Promise<void> {
  if (!disponible() || !ancien || !nouveau) return;
  try {
    const coffre = await lire<EnregCoffre>(META, "coffre");
    if (!coffre) return;
    const nouveauCoffre = await reenvelopper(coffre, ancien, nouveau);
    if (nouveauCoffre) await ecrire(META, { cle: "changement", coffre: nouveauCoffre, prepareLe: Date.now() } satisfies EnregChangement);
  } catch {
    // Le hors ligne ne doit jamais empêcher de changer son mot de passe.
  }
}

export async function appliquerChangement(): Promise<void> {
  if (!disponible()) return;
  const [coffre, changement] = await Promise.all([lire<EnregCoffre>(META, "coffre"), lire<EnregChangement>(META, "changement")]);
  if (changement) await retirerCle(META, "changement");
  if (!coffre || !changement || Date.now() - changement.prepareLe > ATTENTE_MAX_MS) return;
  await ecrire(META, { ...coffre, ...changement.coffre, echecs: 0 });
}

/** Le serveur vient de répondre pour ce compte : le délai de 72 heures repart. */
export async function noterValidation(): Promise<void> {
  const coffre = await lire<EnregCoffre>(META, "coffre");
  if (coffre) await ecrire(META, { ...coffre, derniereValidation: Date.now(), echecs: 0 });
  await toucher();
}

/** Activité de la personne : repousse la redemande du mot de passe. */
export async function toucher(): Promise<void> {
  if (!disponible()) return;
  const ouverte = await lire<EnregOuverte>(META, "ouverte");
  if (ouverte && !deverrouillageExige(ouverte.derniereActivite, Date.now())) {
    await ecrire(META, { ...ouverte, derniereActivite: Date.now() });
  }
}

/** Déconnexion, ou trop d'essais : plus rien du compte ne reste sur l'appareil. */
export async function effacerTout(): Promise<void> {
  if (!disponible()) return;
  await Promise.all([vider(META), vider(FILE), viderBrouillons()]);
  signaler();
}

export interface EtatCoffre {
  email: string;
  nom?: string;
  derniereValidation: number;
  /** Plus de 72 heures sans le serveur : le réseau est exigé. */
  echu: boolean;
  /** La clé est utilisable sans redemander le mot de passe. */
  ouvert: boolean;
}

export async function etatCoffre(): Promise<EtatCoffre | null> {
  if (!disponible()) return null;
  const coffre = await lire<EnregCoffre>(META, "coffre");
  if (!coffre) return null;
  const ouverte = await lire<EnregOuverte>(META, "ouverte");
  const maintenant = Date.now();
  return {
    email: coffre.email,
    derniereValidation: coffre.derniereValidation,
    echu: horsLigneEchu(coffre.derniereValidation, maintenant),
    ouvert: Boolean(ouverte && !deverrouillageExige(ouverte.derniereActivite, maintenant)),
  };
}

export type IssueDeverrouillage = "ok" | "refuse" | "echu" | "absent" | "efface";

/** Déverrouillage hors ligne : le mot de passe ouvre le coffre, ou non. */
export async function deverrouiller(motDePasse: string): Promise<IssueDeverrouillage> {
  if (!disponible()) return "absent";
  const coffre = await lire<EnregCoffre>(META, "coffre");
  if (!coffre) return "absent";
  if (horsLigneEchu(coffre.derniereValidation, Date.now())) return "echu";
  const cle = await ouvrirCoffre(coffre, motDePasse);
  if (!cle) {
    const echecs = (coffre.echecs ?? 0) + 1;
    if (echecs >= ESSAIS_MAX) {
      await effacerTout();
      return "efface";
    }
    await ecrire(META, { ...coffre, echecs });
    return "refuse";
  }
  await ecrire(META, { ...coffre, echecs: 0 });
  await ecrire(META, { cle: "ouverte", cleDonnees: cle, derniereActivite: Date.now() } satisfies EnregOuverte);
  signaler();
  return "ok";
}

/** La clé de données, si elle est ouverte et que le compte n'est pas échu. */
export async function cleActive(): Promise<CryptoKey | null> {
  if (!disponible()) return null;
  const [coffre, ouverte] = await Promise.all([lire<EnregCoffre>(META, "coffre"), lire<EnregOuverte>(META, "ouverte")]);
  const maintenant = Date.now();
  if (!coffre || !ouverte) return null;
  if (deverrouillageExige(ouverte.derniereActivite, maintenant)) return null;
  // Au-delà de 72 heures, la clé reste utilisable EN LIGNE seulement : la
  // coque la réveille après une réponse du serveur (`noterValidation`).
  return ouverte.cleDonnees;
}

export async function appareil(): Promise<string | null> {
  return (await lire<EnregCoffre>(META, "coffre"))?.appareil ?? null;
}

// -------------------------------------------------------------- instantané

export async function enregistrerInstantane(inst: Instantane): Promise<boolean> {
  const cle = await cleActive();
  if (!cle) return false;
  await ecrire(META, { cle: "instantane", ...(await chiffrer(cle, inst)) } satisfies EnregInstantane);
  signaler();
  return true;
}

export async function lireInstantane(): Promise<Instantane | null> {
  const cle = await cleActive();
  if (!cle) return null;
  const e = await lire<EnregInstantane>(META, "instantane");
  if (!e) return null;
  try {
    return await dechiffrer<Instantane>(cle, e);
  } catch {
    return null;
  }
}

// ------------------------------------------------------------ file d'envoi

type SansIdentite<M> = M extends Mutation ? Omit<M, "id" | "rang" | "creeLe"> : never;

/** Met une saisie en file. Rend la mutation, ou `null` si l'appareil n'est pas déverrouillé. */
export async function ajouterSaisie(saisie: SansIdentite<Mutation>): Promise<Mutation | null> {
  const cle = await cleActive();
  if (!cle) return null;
  const existantes = await tout<EnregSaisie>(FILE);
  const rang = existantes.reduce((max, s) => Math.max(max, s.rang), 0) + 1;
  const mutation = { ...saisie, id: newId(), rang, creeLe: new Date().toISOString() } as Mutation;
  await ecrire(FILE, { id: mutation.id, rang, etat: "a_envoyer", message: "", ...(await chiffrer(cle, mutation)) } satisfies EnregSaisie);
  await toucher();
  signaler();
  return mutation;
}

/** Les saisies de l'appareil, dans l'ordre où elles ont été prises. Vide si verrouillé. */
export async function saisiesLocales(): Promise<SaisieLocale[]> {
  const cle = await cleActive();
  if (!cle) return [];
  const lignes = (await tout<EnregSaisie>(FILE)).sort((a, b) => a.rang - b.rang);
  const rendues: SaisieLocale[] = [];
  for (const l of lignes) {
    try {
      rendues.push({ mutation: await dechiffrer<Mutation>(cle, l), etat: l.etat, message: l.message });
    } catch {
      // Chiffrée par une ancienne clé : illisible, donc inutile.
      await retirerCle(FILE, l.id);
    }
  }
  return rendues;
}

/** Compteurs du bandeau, sans déchiffrer. */
export async function compteursFile(): Promise<{ aEnvoyer: number; aRevoir: number }> {
  if (!disponible()) return { aEnvoyer: 0, aRevoir: 0 };
  const [lignes, visites] = await Promise.all([tout<EnregSaisie>(FILE), compteursBrouillons()]);
  return { aEnvoyer: lignes.filter((l) => l.etat === "a_envoyer").length + visites.aEnvoyer, aRevoir: lignes.filter((l) => l.etat !== "a_envoyer").length + visites.aRevoir };
}

export async function marquerSaisie(id: string, etat: EtatSaisie, message: string): Promise<void> {
  const l = await lire<EnregSaisie>(FILE, id);
  if (l) await ecrire(FILE, { ...l, etat, message });
  signaler();
}

export async function retirerSaisie(id: string): Promise<void> {
  await retirerCle(FILE, id);
  signaler();
}
