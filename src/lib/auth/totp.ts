import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Codes à six chiffres d'une application d'authentification (RFC 6238 :
 * HMAC-SHA1, pas de trente secondes), et codes de secours. Sans base.
 */
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const PAS_SECONDES = 30;

export function enBase32(octets: Uint8Array): string {
  let bits = 0;
  let valeur = 0;
  let sortie = "";
  for (const o of octets) {
    valeur = (valeur << 8) | o;
    bits += 8;
    while (bits >= 5) {
      sortie += ALPHABET[(valeur >>> (bits - 5)) & 31];
      bits -= 5;
    }
    valeur &= (1 << bits) - 1;
  }
  return bits > 0 ? sortie + ALPHABET[(valeur << (5 - bits)) & 31] : sortie;
}

export function deBase32(texte: string): Buffer {
  let bits = 0;
  let valeur = 0;
  const sortie: number[] = [];
  for (const c of texte.replace(/[\s=]/g, "").toUpperCase()) {
    const i = ALPHABET.indexOf(c);
    if (i < 0) throw new Error("Clé illisible.");
    valeur = (valeur << 5) | i;
    bits += 5;
    if (bits >= 8) {
      sortie.push((valeur >>> (bits - 8)) & 255);
      bits -= 8;
    }
    valeur &= (1 << bits) - 1;
  }
  return Buffer.from(sortie);
}

export const nouveauSecret = (): string => enBase32(randomBytes(20));

export const pasCourant = (maintenant: Date): number => Math.floor(maintenant.getTime() / 1000 / PAS_SECONDES);

export function codeDuPas(secret: string, pas: number): string {
  const compteur = Buffer.alloc(8);
  compteur.writeBigUInt64BE(BigInt(pas));
  const h = createHmac("sha1", deBase32(secret)).update(compteur).digest();
  const debut = h[h.length - 1] & 15;
  return String((h.readUInt32BE(debut) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/**
 * Pas auquel le code répond, ou null. Un pas de tolérance de chaque côté pour
 * l'horloge du téléphone. Un pas déjà servi ne sert plus : un code lu
 * par-dessus l'épaule est mort dès que son titulaire est entré.
 */
export function pasDuCode(secret: string, code: string, maintenant: Date, dernierPas: number | null): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const courant = pasCourant(maintenant);
  let trouve: number | null = null;
  for (const pas of [courant - 1, courant, courant + 1]) {
    if (timingSafeEqual(Buffer.from(codeDuPas(secret, pas)), Buffer.from(code)) && (dernierPas === null || pas > dernierPas)) trouve ??= pas;
  }
  return trouve;
}

/** Adresse que lit l'application d'authentification, par le code QR. */
export const adresseTotp = (secret: string, compte: string, emetteur: string): string =>
  `otpauth://totp/${encodeURIComponent(`${emetteur}:${compte}`)}?secret=${secret}&issuer=${encodeURIComponent(emetteur)}&algorithm=SHA1&digits=6&period=${PAS_SECONDES}`;

/** Dix caractères sans ambiguïté : cinquante bits tirés au hasard. */
export function nouveauxCodesSecours(nombre = 8): string[] {
  return Array.from({ length: nombre }, () => {
    const c = enBase32(randomBytes(7)).slice(0, 10);
    return `${c.slice(0, 5)}-${c.slice(5)}`;
  });
}

/** « abcde fghij » → « ABCDEFGHIJ » ; null si ce n'est pas un code de secours. */
export function codeSecoursNormalise(saisie: string): string | null {
  const c = saisie.replace(/[\s-]/g, "").toUpperCase();
  return /^[A-Z2-7]{10}$/.test(c) ? c : null;
}
