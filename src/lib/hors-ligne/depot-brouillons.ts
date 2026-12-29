"use client";

/**
 * Rangement brut des brouillons de rapports de visite sur l'appareil
 * (IndexedDB). Une base à part : ajouter un magasin à `maria-hors-ligne`
 * attendrait la fermeture de tout onglet resté sur l'ancienne version.
 * Rien ici ne chiffre : voir `brouillons-visite.ts`, seul à écrire.
 */

const BASE = "maria-visites";
const MAGASIN = "brouillons";

let connexion: Promise<IDBDatabase> | null = null;

function ouvrir(): Promise<IDBDatabase> {
  connexion ??= new Promise((resoudre, rejeter) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(MAGASIN, { keyPath: "id" });
    r.onsuccess = () => resoudre(r.result);
    r.onerror = () => {
      connexion = null;
      rejeter(r.error);
    };
  });
  return connexion;
}

async function agir<T>(mode: IDBTransactionMode, geste: (m: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const b = await ouvrir();
  return new Promise((resoudre, rejeter) => {
    const t = b.transaction(MAGASIN, mode);
    const r = geste(t.objectStore(MAGASIN));
    // La fin de la TRANSACTION, pas de la demande : un quota plein ne se voit qu'ici.
    t.oncomplete = () => resoudre(r.result);
    t.onerror = () => rejeter(t.error);
    t.onabort = () => rejeter(t.error);
  });
}

export const lireBrut = <T>(id: string) => agir("readonly", (m) => m.get(id) as IDBRequest<T | undefined>);
export const toutBrut = <T>() => agir("readonly", (m) => m.getAll() as IDBRequest<T[]>);
export const ecrireBrut = <T extends { id: string }>(v: T) => agir("readwrite", (m) => m.put(v)).then(() => undefined);
export const retirerBrut = (id: string) => agir("readwrite", (m) => m.delete(id));
export const viderBrouillons = () => agir("readwrite", (m) => m.clear());

/** État d'un brouillon, gardé en clair pour se compter sans mot de passe. */
export type Attente = "non" | "a_envoyer" | "a_revoir";

export async function compteursBrouillons(): Promise<{ aEnvoyer: number; aRevoir: number }> {
  const lignes = await toutBrut<{ attente: Attente }>();
  return { aEnvoyer: lignes.filter((l) => l.attente === "a_envoyer").length, aRevoir: lignes.filter((l) => l.attente === "a_revoir").length };
}
