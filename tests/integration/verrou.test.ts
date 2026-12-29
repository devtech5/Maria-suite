import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { organizations, sessions, users } from "@/db/schema";
import { connexionPrecedente, deverrouillerSessionId, maintenirSessionId, signalerPresence, verrouillerSessionId } from "@/lib/auth/session";
import { sessionEchue, sessionVerrouillee, VERROUILLAGE_AUTOMATIQUE } from "@/lib/auth/verrou";
import { newId } from "@/lib/ids";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let user: string;
let org: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ userId: user, organizationId: org } = await semerEntreprise(db));
});
afterAll(async () => fermer());

async function nouvelleSession(derniereActivite = new Date()) {
  const id = newId();
  await db.insert(sessions).values({
    id,
    userId: user,
    organizationId: org,
    tokenHash: id,
    expiresAt: new Date(Date.now() + 86_400_000),
    lastSeenAt: derniereActivite,
  });
  return id;
}

const etat = async (id: string) => (await db.select().from(sessions).where(eq(sessions.id, id)))[0];

describe("verrou de session en base", () => {
  it("le délai par défaut est de quinze minutes, et la base refuse un délai absurde", async () => {
    const [o] = await db.select({ d: organizations.delaiVerrouillageMinutes }).from(organizations).where(eq(organizations.id, org));
    expect(o.d).toBe(15);
    await expect(db.update(organizations).set({ delaiVerrouillageMinutes: 0 }).where(eq(organizations.id, org))).rejects.toThrow();
  });

  it("un signe de vie entretient une session active", async () => {
    const id = await nouvelleSession(new Date(Date.now() - 5 * 60_000));
    expect(await signalerPresence(id, 10)).toBe(true);
    const s = await etat(id);
    expect(Date.now() - s.lastSeenAt.getTime()).toBeLessThan(5_000);
    expect(s.verrouilleeLe).toBeNull();
  });

  it("verrouillage automatique désactivé : une session longtemps inactive n'est pas voilée par un signe de vie", async () => {
    const id = await nouvelleSession(new Date(Date.now() - 60 * 60_000));
    expect(await signalerPresence(id, 10)).toBe(true);
    expect((await etat(id)).verrouilleeLe).toBeNull();
  });

  it("une session voilée le reste malgré l'activité, jusqu'au déverrouillage", async () => {
    const id = await nouvelleSession();
    await verrouillerSessionId(id);
    const premiere = (await etat(id)).verrouilleeLe;
    await verrouillerSessionId(id);
    // La première heure de verrou reste.
    expect((await etat(id)).verrouilleeLe?.getTime()).toBe(premiere?.getTime());
    expect(await signalerPresence(id, 10)).toBe(false);

    await deverrouillerSessionId(id);
    expect((await etat(id)).verrouilleeLe).toBeNull();
    expect(await signalerPresence(id, 10)).toBe(true);
  });

  it("une salle affichée maintient la session contre la déconnexion, sans toucher la dernière activité", async () => {
    const id = await nouvelleSession(new Date(Date.now() - 60 * 60_000));
    await maintenirSessionId(id);
    const s = await etat(id);
    expect(Date.now() - (s.maintenueLe?.getTime() ?? 0)).toBeLessThan(5_000);
    // La dernière activité ne bouge pas.
    expect(Date.now() - s.lastSeenAt.getTime()).toBeGreaterThan(59 * 60_000);
    // Verrouillage automatique désactivé : l'inactivité seule ne voile plus.
    expect(sessionVerrouillee({ verrouilleeLe: s.verrouilleeLe, derniereActivite: s.lastSeenAt, delaiMinutes: 15, maintenant: new Date(), automatique: VERROUILLAGE_AUTOMATIQUE })).toBe(false);
    expect(sessionEchue({ derniereActivite: s.lastSeenAt, maintenueLe: s.maintenueLe, maintenant: new Date() })).toBe(false);
  });
});

describe("connexion précédente", () => {
  it("rend la plus récente des autres sessions du compte, même fermée, et rien à la toute première", async () => {
    const autre = await semerCompte();
    const poser = async (creeLe: string, revoquee = false) => {
      const id = newId();
      await db.insert(sessions).values({ id, userId: autre, tokenHash: id, expiresAt: new Date(Date.now() + 86_400_000), createdAt: new Date(creeLe), revokedAt: revoquee ? new Date() : null });
      return id;
    };
    const premiere = await poser("2026-12-28T08:00:00Z", true);
    expect(await connexionPrecedente(autre, premiere)).toBeNull();
    await poser("2026-12-29T08:00:00Z", true);
    const courante = await poser("2026-12-29T14:00:00Z");
    expect(await connexionPrecedente(autre, courante)).toEqual(new Date("2026-12-29T08:00:00Z"));
  });
});

async function semerCompte(): Promise<string> {
  const id = newId();
  await db.insert(users).values({ id, fullName: "Compte de test", email: `${id}@maria-groupe.com` });
  return id;
}
