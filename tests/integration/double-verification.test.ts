import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, notifications, roles, users } from "@/db/schema";
import { activer, consommerCode, etatDouble, preparerSecret, retirer, secretEnAttente } from "@/lib/auth/double-verification";
import { codeDuPas, pasCourant } from "@/lib/auth/totp";
import { enregistrerErreur } from "@/lib/erreurs-recentes";
import { alerterErreurs, jetonValide } from "@/lib/rappels";

import { newId } from "@/lib/ids";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  const roleId = newId();
  await db.insert(roles).values({ id: roleId, organizationId: org, key: "proprietaire", name: "Propriétaire" }).onConflictDoNothing();
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId: user, roleId, status: "actif", isOwner: true });
});
afterAll(async () => fermer());

describe("double vérification", () => {
  it("s'active sur un code juste ; un code ne sert qu'une fois, même envoyé deux fois à la fois", async () => {
    const t = new Date();
    await preparerSecret(user);
    const secret = (await secretEnAttente(user))!;
    const [ligne] = await db.select().from(users).where(eq(users.id, user));
    expect(ligne.totpSecretChiffre).not.toContain(secret);
    expect(await consommerCode(user, codeDuPas(secret, pasCourant(t)), t)).toBeNull();

    const codes = (await activer(user, codeDuPas(secret, pasCourant(t)), t))!;
    expect(codes).toHaveLength(8);
    expect(await secretEnAttente(user)).toBeNull();
    // Une clé active ne se remplace pas en douce.
    await preparerSecret(user);
    const plusTard = new Date(t.getTime() + 60_000);
    const suivant = codeDuPas(secret, pasCourant(plusTard));
    expect(await consommerCode(user, codeDuPas(secret, pasCourant(t)), t)).toBeNull();
    const deux = await Promise.all([consommerCode(user, suivant, plusTard), consommerCode(user, suivant, plusTard)]);
    expect(deux.filter(Boolean)).toEqual(["telephone"]);

    const secours = await Promise.all([consommerCode(user, codes[0]), consommerCode(user, codes[0])]);
    expect(secours.filter(Boolean)).toEqual(["secours"]);
    expect((await etatDouble(user)).codesRestants).toBe(7);
    await retirer(user);
    expect(await etatDouble(user)).toEqual({ actifLe: null, codesRestants: 0 });
    expect(await consommerCode(user, codes[1])).toBeNull();
  });
});

describe("alerte de panne et minuterie", () => {
  it("prévient le propriétaire une fois par heure, sans le message d'erreur", async () => {
    expect(await alerterErreurs(org)).toBe(0);
    enregistrerErreur({ digest: "abc123", message: "donnée secrète", chemin: "/tresorerie?q=nom", horodatage: new Date().toISOString() });
    expect(await alerterErreurs(org)).toBe(1);
    enregistrerErreur({ digest: "def456", message: "x", chemin: "/", horodatage: new Date().toISOString() });
    expect(await alerterErreurs(org)).toBe(0);
    const lignes = await db.select().from(notifications).where(eq(notifications.userId, user));
    expect(lignes).toHaveLength(1);
    expect(lignes[0].corps).toBe("Écran : /tresorerie. Dernier code : abc123.");
  });
  it("n'ouvre la route des rappels qu'au serveur", () => {
    for (const j of [null, "", "00", "zz", "a".repeat(64)]) expect(jetonValide(j)).toBe(false);
  });
});
