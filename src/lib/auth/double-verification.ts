import "server-only";

import { createHmac } from "node:crypto";

import { and, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { cookies } from "next/headers";

import { db } from "@/db";
import { users } from "@/db/schema";
import { env } from "@/env";
import { chiffrer, dechiffrer } from "@/lib/chiffrement";

import { codeSecoursNormalise, nouveauSecret, nouveauxCodesSecours, pasDuCode } from "./totp";

/**
 * Double vérification à la connexion : le mot de passe, puis un code que donne
 * le téléphone. Choisie par chacun, pour son compte.
 *
 * Entre les deux étapes il n'y a PAS de session : seulement un cookie chiffré,
 * valable cinq minutes, qui dit quel compte a passé la première.
 */
const USAGE_SECRET = "double-verification";
const USAGE_ETAPE = "double-verification-etape";
const COOKIE_ETAPE = "maria_verification";
const DUREE_ETAPE_MS = 5 * 60_000;

const empreinteSecours = (code: string) => createHmac("sha256", env.AUTH_SECRET).update(`secours:${code}`).digest("hex");
/** Lie l'étape au mot de passe du moment : le changer annule une étape en attente. */
const marque = (passwordHash: string | null) => createHmac("sha256", env.AUTH_SECRET).update(`etape:${passwordHash ?? ""}`).digest("base64url");

export async function ouvrirEtape(userId: string, passwordHash: string | null): Promise<void> {
  const expire = Date.now() + DUREE_ETAPE_MS;
  (await cookies()).set(COOKIE_ETAPE, chiffrer(JSON.stringify({ userId, expire, marque: marque(passwordHash) }), USAGE_ETAPE), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    expires: new Date(expire),
  });
}

export async function lireEtape(): Promise<{ userId: string; marque: string } | null> {
  const scelle = (await cookies()).get(COOKIE_ETAPE)?.value;
  if (!scelle) return null;
  try {
    const e = JSON.parse(dechiffrer(scelle, USAGE_ETAPE)) as { userId: string; expire: number; marque: string };
    return e.expire > Date.now() ? { userId: e.userId, marque: e.marque } : null;
  } catch {
    return null;
  }
}

export const etapeValable = (etape: { marque: string }, passwordHash: string | null) => etape.marque === marque(passwordHash);

export async function fermerEtape(): Promise<void> {
  (await cookies()).delete(COOKIE_ETAPE);
}

/** Clé en attente d'activation. Une clé déjà active ne se remplace pas : il faut d'abord la retirer. */
export async function preparerSecret(userId: string): Promise<void> {
  await db
    .update(users)
    .set({ totpSecretChiffre: chiffrer(nouveauSecret(), USAGE_SECRET), totpDernierPas: null, updatedAt: new Date() })
    .where(and(eq(users.id, userId), isNull(users.totpActifLe)));
}

/** Clé en attente, pour la montrer à son titulaire. Une clé active ne se relit jamais. */
export async function secretEnAttente(userId: string): Promise<string | null> {
  const [u] = await db.select({ s: users.totpSecretChiffre }).from(users).where(and(eq(users.id, userId), isNull(users.totpActifLe)));
  try {
    return u?.s ? dechiffrer(u.s, USAGE_SECRET) : null;
  } catch {
    return null;
  }
}

export async function etatDouble(userId: string): Promise<{ actifLe: Date | null; codesRestants: number }> {
  const [u] = await db.select({ le: users.totpActifLe, codes: users.codesSecoursHash }).from(users).where(eq(users.id, userId));
  return { actifLe: u?.le ?? null, codesRestants: u?.codes.length ?? 0 };
}

/** Active la clé en attente si le code répond. Rend les codes de secours, montrés cette seule fois. */
export async function activer(userId: string, code: string, maintenant = new Date()): Promise<string[] | null> {
  const secret = await secretEnAttente(userId);
  const pas = secret ? pasDuCode(secret, code.replace(/\s/g, ""), maintenant, null) : null;
  if (pas === null) return null;
  const codes = nouveauxCodesSecours();
  const faits = await db
    .update(users)
    .set({ totpActifLe: maintenant, totpDernierPas: pas, codesSecoursHash: codes.map((c) => empreinteSecours(codeSecoursNormalise(c)!)), updatedAt: maintenant })
    .where(and(eq(users.id, userId), isNull(users.totpActifLe), isNotNull(users.totpSecretChiffre)))
    .returning({ id: users.id });
  return faits.length > 0 ? codes : null;
}

/**
 * Vérifie un code et le CONSOMME, dans une écriture conditionnelle : le même
 * code, envoyé deux fois à la fois, n'ouvre qu'une session.
 */
export async function consommerCode(userId: string, saisie: string, maintenant = new Date()): Promise<"telephone" | "secours" | null> {
  const secours = codeSecoursNormalise(saisie);
  if (secours) {
    const h = empreinteSecours(secours);
    const faits = await db
      .update(users)
      .set({ codesSecoursHash: sql`array_remove(${users.codesSecoursHash}, ${h})`, updatedAt: maintenant })
      .where(and(eq(users.id, userId), isNotNull(users.totpActifLe), sql`${h} = any(${users.codesSecoursHash})`))
      .returning({ id: users.id });
    return faits.length > 0 ? "secours" : null;
  }
  const [u] = await db.select({ s: users.totpSecretChiffre, dernier: users.totpDernierPas, le: users.totpActifLe }).from(users).where(eq(users.id, userId));
  if (!u?.s || !u.le) return null;
  const pas = pasDuCode(dechiffrer(u.s, USAGE_SECRET), saisie.replace(/\s/g, ""), maintenant, u.dernier);
  if (pas === null) return null;
  const faits = await db
    .update(users)
    .set({ totpDernierPas: pas, updatedAt: maintenant })
    .where(and(eq(users.id, userId), or(isNull(users.totpDernierPas), lt(users.totpDernierPas, pas))))
    .returning({ id: users.id });
  return faits.length > 0 ? "telephone" : null;
}

/** Colonnes d'un compte sans double vérification. Sert au retrait, et au nouveau mot de passe donné par un responsable. */
export const SANS_DOUBLE = { totpSecretChiffre: null, totpActifLe: null, totpDernierPas: null, codesSecoursHash: [] as string[] };

export async function retirer(userId: string): Promise<void> {
  await db.update(users).set({ ...SANS_DOUBLE, updatedAt: new Date() }).where(eq(users.id, userId));
}
