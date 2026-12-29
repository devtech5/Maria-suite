"use client";

/**
 * Rapports de visite en cours, gardés sur l'appareil avec leurs photos, et
 * leur envoi. Le même envoi sert à l'écran en ligne et à la synchronisation.
 *
 * Tout est chiffré par la clé du compte (`base-locale.ts`) et effacé à la
 * déconnexion. Sans clé ouverte, rien ne se garde : l'écran le dit.
 */

import { newId } from "@/lib/ids";
import type { DonneesVisite } from "@/modules/projets/visites-regles";

import { cleActive, signaler, toucher } from "./base-locale";
import { chiffrer, chiffrerOctets, dechiffrer, dechiffrerOctets, type Chiffre } from "./chiffrement";
import { ecrireBrut, lireBrut, retirerBrut, toutBrut, type Attente } from "./depot-brouillons";
import { EN_TETE_SYNCHRO } from "./regles";

export interface BrouillonVisite {
  id: string;
  /** Version connue du serveur ; nul tant qu'il ne l'a pas reçu. */
  version: number | null;
  donnees: DonneesVisite;
  modifieLe: string;
  /** Le serveur détient exactement ceci. */
  synchronise: boolean;
  /** Terminé sans réseau : à transmettre dès qu'il revient. */
  transmettre: boolean;
  /** Dernier refus du serveur, à lire par la personne. */
  message: string;
  conflit: boolean;
}

interface Enreg extends Chiffre {
  id: string;
  rapportId: string;
  genre: "rapport" | "photo";
  attente: Attente;
}

const cleRapport = (id: string) => `r:${id}`;
const clePhoto = (id: string) => `p:${id}`;

/** Range le brouillon. Faux si l'appareil n'est pas prêt, ou plein. */
export async function garderBrouillon(b: BrouillonVisite): Promise<boolean> {
  try {
    const cle = await cleActive();
    if (!cle) return false;
    const attente = b.message ? "a_revoir" : b.synchronise ? "non" : "a_envoyer";
    await ecrireBrut<Enreg>({ id: cleRapport(b.id), rapportId: b.id, genre: "rapport", attente, ...(await chiffrer(cle, b)) });
    await toucher();
    signaler();
    return true;
  } catch {
    return false;
  }
}

export async function garderPhoto(rapportId: string, photoId: string, image: Blob): Promise<boolean> {
  try {
    const cle = await cleActive();
    if (!cle) return false;
    await ecrireBrut<Enreg>({ id: clePhoto(photoId), rapportId, genre: "photo", attente: "non", ...(await chiffrerOctets(cle, await image.arrayBuffer())) });
    return true;
  } catch {
    return false;
  }
}

export async function lirePhoto(photoId: string): Promise<Blob | null> {
  try {
    const cle = await cleActive();
    const e = cle && (await lireBrut<Enreg>(clePhoto(photoId)));
    return cle && e ? new Blob([await dechiffrerOctets(cle, e)], { type: "image/jpeg" }) : null;
  } catch {
    return null;
  }
}

export const retirerPhoto = (photoId: string) => retirerBrut(clePhoto(photoId)).catch(() => undefined);

export async function lireBrouillon(id: string): Promise<BrouillonVisite | null> {
  try {
    const cle = await cleActive();
    const e = cle && (await lireBrut<Enreg>(cleRapport(id)));
    return cle && e ? await dechiffrer<BrouillonVisite>(cle, e) : null;
  } catch {
    return null;
  }
}

/** Les brouillons de l'appareil, le plus récent d'abord. Vide si verrouillé. */
export async function brouillonsLocaux(): Promise<BrouillonVisite[]> {
  try {
    const cle = await cleActive();
    if (!cle) return [];
    const rendus: BrouillonVisite[] = [];
    for (const e of await toutBrut<Enreg>()) {
      if (e.genre !== "rapport") continue;
      const b = await dechiffrer<BrouillonVisite>(cle, e).catch(() => null);
      if (b) rendus.push(b);
    }
    return rendus.sort((a, b) => b.modifieLe.localeCompare(a.modifieLe));
  } catch {
    return [];
  }
}

/** Oublie le rapport et ses photos sur cet appareil. */
export async function oublierBrouillon(id: string): Promise<void> {
  try {
    for (const e of await toutBrut<Enreg>()) if (e.rapportId === id) await retirerBrut(e.id);
  } catch {
    // Rien à oublier : navigation privée, base absente.
  }
  signaler();
}

// -------------------------------------------------------------------- envoi

export type IssueEnvoi =
  | { issue: "enregistre"; version: number }
  | { issue: "transmis"; version: number; numero: string }
  | { issue: "conflit" | "refus" | "reessayer"; message: string; version: number | null }
  | { issue: "hors_ligne" };

async function appeler(chemin: string, init: RequestInit): Promise<{ status: number; corps: Record<string, unknown> }> {
  const r = await fetch(chemin, { ...init, cache: "no-store", credentials: "same-origin", redirect: "manual", headers: { ...init.headers, [EN_TETE_SYNCHRO]: "1" } });
  // Sans cookie de session, le proxy renvoie vers la connexion.
  if (r.type === "opaqueredirect") return { status: 401, corps: { message: "Votre session a pris fin : reconnectez-vous." } };
  return { status: r.status, corps: await r.json().catch(() => ({})) };
}

/** Session perdue ou serveur en peine : rien à corriger, il suffira de recommencer. */
const issueDe = (status: number) => (status === 409 ? "conflit" : status === 401 || status >= 500 ? "reessayer" : "refus");

/** Ce navigateur, sous un identifiant tiré au hasard : le serveur sait qu'un renvoi vient de lui. */
function appareil(): string | null {
  try {
    const connu = localStorage.getItem("maria-visites-appareil");
    if (connu) return connu;
    const neuf = newId();
    localStorage.setItem("maria-visites-appareil", neuf);
    return neuf;
  } catch {
    return null;
  }
}

const messageDe = (corps: Record<string, unknown>) => (typeof corps.message === "string" ? corps.message : "Le serveur n'a pas répondu comme prévu. Réessayez.");

/**
 * Envoie le contenu, puis une à une les photos que le serveur n'a pas, puis
 * transmet. Chaque pas se rejoue sans doublon : une coupure au milieu reprend
 * où elle s'est arrêtée.
 */
export async function envoyerVisite(
  b: Pick<BrouillonVisite, "id" | "version" | "donnees">,
  o: { transmettre: boolean; forcer?: boolean; photo?: (id: string) => Blob | null | undefined; avancee?: (faites: number, total: number) => void },
): Promise<IssueEnvoi> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return { issue: "hors_ligne" };
  let version = b.version;
  try {
    const { status, corps } = await appeler("/api/visites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: b.id, version, forcer: o.forcer === true, appareil: appareil(), donnees: b.donnees }) });
    if (corps.issue !== "enregistre") return { issue: issueDe(status), message: messageDe(corps), version };
    version = corps.version as number;

    const manquantes = corps.manquantes as string[];
    let perdues = 0;
    for (const [i, id] of manquantes.entries()) {
      o.avancee?.(i, manquantes.length);
      const image = o.photo?.(id) ?? (await lirePhoto(id));
      if (!image) {
        perdues++;
        continue;
      }
      const p = await appeler(`/api/visites/${b.id}/photos/${id}`, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: image });
      if (p.corps.issue !== "recue") return { issue: issueDe(p.status), message: messageDe(p.corps), version };
    }
    if (perdues > 0) return { issue: "refus", message: `${perdues} photo${perdues > 1 ? "s sont introuvables" : " est introuvable"} sur cet appareil : retirez-${perdues > 1 ? "les" : "la"} ou reprenez-${perdues > 1 ? "les" : "la"}.`, version };

    if (!o.transmettre) return { issue: "enregistre", version };
    const t = await appeler(`/api/visites/${b.id}/transmettre`, { method: "POST" });
    if (t.corps.issue !== "transmis") return { issue: issueDe(t.status), message: messageDe(t.corps), version };
    return { issue: "transmis", version, numero: t.corps.numero as string };
  } catch {
    // `fetch` qui échoue : réseau coupé en route.
    return { issue: "hors_ligne" };
  }
}

const verrou = (id: string) => `maria-visite-${id}`;

/** L'écran de saisie tient son rapport : la synchronisation de fond n'y touche pas. Rend de quoi le lâcher. */
export function tenirVisite(id: string): () => void {
  const abandon = new AbortController();
  let lacher: (() => void) | null = null;
  navigator.locks
    ?.request(verrou(id), { signal: abandon.signal }, () => new Promise<void>((fin) => (lacher = fin)))
    .catch(() => undefined);
  return () => {
    if (lacher) lacher();
    else abandon.abort();
  };
}

async function envoyerUn(id: string): Promise<IssueEnvoi["issue"] | null> {
  const b = await lireBrouillon(id);
  // Un refus ou un conflit attend la décision de la personne.
  if (!b || b.synchronise || b.message) return null;
  const r = await envoyerVisite(b, { transmettre: b.transmettre });
  if (r.issue === "transmis") await oublierBrouillon(id);
  else if (r.issue === "enregistre") await garderBrouillon({ ...b, version: r.version, synchronise: true });
  else if (r.issue === "refus" || r.issue === "conflit") await garderBrouillon({ ...b, version: r.version, message: r.message, conflit: r.issue === "conflit" });
  return r.issue;
}

const COPIE_GARDEE_MS = 7 * 24 * 3600 * 1000;

/** Appelé par la synchronisation : envoie ce qui a été rédigé sans réseau. */
export async function envoyerBrouillonsEnAttente(): Promise<{ envoyes: number; refuses: number; conflits: number }> {
  const bilan = { envoyes: 0, refuses: 0, conflits: 0 };
  for (const { id, synchronise, modifieLe } of await brouillonsLocaux()) {
    // Le serveur a tout : la copie ne sert qu'à reprendre sans réseau, une semaine.
    if (synchronise && Date.now() - Date.parse(modifieLe) > COPIE_GARDEE_MS) await oublierBrouillon(id);
    const issue = navigator.locks ? await navigator.locks.request(verrou(id), { ifAvailable: true }, (l) => (l ? envoyerUn(id) : null)) : await envoyerUn(id);
    if (issue === "hors_ligne" || issue === "reessayer") break;
    if (issue === "transmis" || issue === "enregistre") bilan.envoyes++;
    if (issue === "refus") bilan.refuses++;
    if (issue === "conflit") bilan.conflits++;
  }
  return bilan;
}
