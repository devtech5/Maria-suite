/**
 * Chiffrement des données gardées sur l'appareil (WebCrypto seul, aucune
 * dépendance). Marche dans le navigateur comme sous Node, où les tests le
 * vérifient.
 *
 * Deux clés :
 * - la clé de DONNÉES (AES-GCM 256), tirée au hasard une fois par compte et
 *   par appareil, chiffre l'instantané et la file d'envoi ;
 * - la clé du MOT DE PASSE (PBKDF2-SHA-256, sel aléatoire) ne sert qu'à
 *   envelopper la première. Seule l'enveloppe est écrite sur l'appareil.
 *
 * Désenvelopper avec un mauvais mot de passe échoue (étiquette GCM) : c'est
 * le déverrouillage hors ligne, sans empreinte du mot de passe stockée.
 * La clé de données désenveloppée n'est jamais exportable.
 */

const ITERATIONS = 200_000;

function sousCrypto(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c?.subtle) throw new Error("Chiffrement indisponible sur cet appareil (contexte non sécurisé).");
  return c.subtle;
}

/** Copie dans un ArrayBuffer neuf : WebCrypto refuse certains tampons partagés. */
const tampon = (o: Uint8Array): ArrayBuffer => o.slice().buffer as ArrayBuffer;

export function aleatoire(n: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

export async function cleDuMotDePasse(motDePasse: string, sel: Uint8Array): Promise<CryptoKey> {
  const s = sousCrypto();
  const base = await s.importKey("raw", tampon(new TextEncoder().encode(motDePasse)), "PBKDF2", false, ["deriveKey"]);
  return s.deriveKey(
    { name: "PBKDF2", salt: tampon(sel), iterations: ITERATIONS, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );
}

export interface Coffre {
  sel: Uint8Array;
  iv: Uint8Array;
  enveloppe: ArrayBuffer;
}

/** Crée la clé de données d'un compte, enveloppée par son mot de passe. */
export async function creerCoffre(motDePasse: string): Promise<{ coffre: Coffre; cle: CryptoKey }> {
  const s = sousCrypto();
  const sel = aleatoire(16);
  const iv = aleatoire(12);
  const cleMdp = await cleDuMotDePasse(motDePasse, sel);
  const brute = await s.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  const enveloppe = await s.wrapKey("raw", brute, cleMdp, { name: "AES-GCM", iv: tampon(iv) });
  // On rend une copie NON exportable : la clé brute sort du champ ici.
  const cle = await s.unwrapKey("raw", enveloppe, cleMdp, { name: "AES-GCM", iv: tampon(iv) }, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { coffre: { sel, iv, enveloppe }, cle };
}

/** Rend la clé de données, ou `null` si le mot de passe ne l'ouvre pas. */
export async function ouvrirCoffre(coffre: Coffre, motDePasse: string): Promise<CryptoKey | null> {
  const s = sousCrypto();
  try {
    const cleMdp = await cleDuMotDePasse(motDePasse, coffre.sel);
    return await s.unwrapKey("raw", coffre.enveloppe, cleMdp, { name: "AES-GCM", iv: tampon(coffre.iv) }, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  } catch {
    return null;
  }
}

export interface Chiffre {
  iv: Uint8Array;
  donnees: ArrayBuffer;
}

export async function chiffrer(cle: CryptoKey, valeur: unknown): Promise<Chiffre> {
  const iv = aleatoire(12);
  const clair = new TextEncoder().encode(JSON.stringify(valeur));
  const donnees = await sousCrypto().encrypt({ name: "AES-GCM", iv: tampon(iv) }, cle, tampon(clair));
  return { iv, donnees };
}

export async function dechiffrer<T>(cle: CryptoKey, c: Chiffre): Promise<T> {
  const clair = await sousCrypto().decrypt({ name: "AES-GCM", iv: tampon(c.iv) }, cle, c.donnees);
  return JSON.parse(new TextDecoder().decode(clair)) as T;
}

/** Un fichier (photo), chiffré tel quel : le passer en JSON le grossirait d'un tiers. */
export async function chiffrerOctets(cle: CryptoKey, octets: ArrayBuffer): Promise<Chiffre> {
  const iv = aleatoire(12);
  return { iv, donnees: await sousCrypto().encrypt({ name: "AES-GCM", iv: tampon(iv) }, cle, octets) };
}

export const dechiffrerOctets = (cle: CryptoKey, c: Chiffre): Promise<ArrayBuffer> => sousCrypto().decrypt({ name: "AES-GCM", iv: tampon(c.iv) }, cle, c.donnees);

/**
 * Même clé de données, nouvelle enveloppe : à un changement de mot de passe,
 * les données et la file restent lisibles. Rend `null` si l'ancien mot de
 * passe n'ouvre pas le coffre. La clé n'est exportable que le temps de la
 * ré-envelopper, dans cette fonction.
 */
export async function reenvelopper(coffre: Coffre, ancien: string, nouveau: string): Promise<Coffre | null> {
  const s = sousCrypto();
  let brute: CryptoKey;
  try {
    const cleAncienne = await cleDuMotDePasse(ancien, coffre.sel);
    brute = await s.unwrapKey("raw", coffre.enveloppe, cleAncienne, { name: "AES-GCM", iv: tampon(coffre.iv) }, { name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
  } catch {
    return null;
  }
  const sel = aleatoire(16);
  const iv = aleatoire(12);
  const cleNouvelle = await cleDuMotDePasse(nouveau, sel);
  const enveloppe = await s.wrapKey("raw", brute, cleNouvelle, { name: "AES-GCM", iv: tampon(iv) });
  return { sel, iv, enveloppe };
}

