import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import { memberships, roles, sessions, users } from "@/db/schema";
import { newId } from "@/lib/ids";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

/** La session que voient les actions : changée test par test. */
const session = vi.hoisted(() => ({
  courante: { userId: "", organizationId: "", estProprietaire: false } as {
    userId: string;
    organizationId: string;
    estProprietaire: boolean;
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/dal", () => ({ exigerEntreprise: async () => session.courante }));
vi.mock("@/lib/droits/garde", () => ({
  refusDroit: async () => null,
  exigerDroit: async () => session.courante,
}));

const { ajouterMembre, supprimerMembre } = await import("@/app/(gestion)/membres/actions");
const { listerMembres, rattachementDe } = await import("@/lib/auth/membres");

let db: typeof Db;
let fermer: () => Promise<void>;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
});
afterAll(async () => fermer());

async function semer() {
  const { organizationId, userId: proprietaireId } = await semerEntreprise(db);
  const roleProprietaire = newId();
  const roleGerant = newId();
  await db.insert(roles).values([
    { id: roleProprietaire, organizationId, key: "proprietaire", name: "Propriétaire" },
    { id: roleGerant, organizationId, key: "gerant", name: "Gérant" },
  ]);
  const proprietaire = newId();
  await db.insert(memberships).values({
    id: proprietaire, organizationId, userId: proprietaireId, roleId: roleProprietaire, status: "actif", isOwner: true,
  });

  const gerantId = newId();
  const email = `gerant-${gerantId}@maria-groupe.com`;
  await db.insert(users).values({ id: gerantId, fullName: "Fabrice", email, passwordHash: "x" });
  const gerant = newId();
  await db.insert(memberships).values({ id: gerant, organizationId, userId: gerantId, roleId: roleGerant, status: "actif" });
  await db.insert(sessions).values({ id: newId(), userId: gerantId, tokenHash: `t-${gerantId}`, expiresAt: new Date(Date.now() + 3_600_000) });

  return { organizationId, proprietaireId, proprietaire, gerantId, gerant, email, roleGerant };
}

describe("suppression d'un utilisateur", () => {
  beforeEach(() => {
    session.courante = { userId: "", organizationId: "", estProprietaire: false };
  });

  it("est refusée à un gérant", async () => {
    const e = await semer();
    session.courante = { userId: e.gerantId, organizationId: e.organizationId, estProprietaire: false };
    const r = await supprimerMembre(e.proprietaire);
    expect(r.ok).toBe(false);
    expect(await rattachementDe(e.organizationId, e.proprietaire)).not.toBeNull();
  });

  it("ne touche ni le propriétaire ni soi-même", async () => {
    const e = await semer();
    session.courante = { userId: e.proprietaireId, organizationId: e.organizationId, estProprietaire: true };
    expect((await supprimerMembre(e.proprietaire)).ok).toBe(false);
  });

  it("retire la personne de la liste, garde la ligne, coupe sa connexion", async () => {
    const e = await semer();
    session.courante = { userId: e.proprietaireId, organizationId: e.organizationId, estProprietaire: true };

    const r = await supprimerMembre(e.gerant);
    expect(r.ok).toBe(true);

    const liste = await listerMembres(e.organizationId);
    expect(liste.map((m) => m.membershipId)).toEqual([e.proprietaire]);
    expect(await rattachementDe(e.organizationId, e.gerant)).toBeNull();

    const [ligne] = await db.select().from(memberships).where(eq(memberships.id, e.gerant));
    expect(ligne.deletedAt).not.toBeNull();
    expect(ligne.status).toBe("suspendu");

    const [compte] = await db.select().from(users).where(eq(users.id, e.gerantId));
    expect(compte.passwordHash).toBeNull();
    const ouvertes = await db.select().from(sessions).where(eq(sessions.userId, e.gerantId));
    expect(ouvertes.every((s) => s.revokedAt !== null)).toBe(true);
  });

  it("se rouvre en recréant le compte avec la même adresse", async () => {
    const e = await semer();
    session.courante = { userId: e.proprietaireId, organizationId: e.organizationId, estProprietaire: true };
    await supprimerMembre(e.gerant);

    const donnees = new FormData();
    donnees.set("nom", "Fabrice");
    donnees.set("email", e.email);
    donnees.set("roleId", e.roleGerant);
    const r = await ajouterMembre({}, donnees);
    expect(r.erreur).toBeUndefined();
    expect(r.motDePasse).toBeTruthy();

    const [ligne] = await db.select().from(memberships).where(eq(memberships.id, e.gerant));
    expect(ligne.deletedAt).toBeNull();
    expect(ligne.status).toBe("actif");
  });
});

describe("liste vue par un gérant", () => {
  it("ne montre pas le propriétaire", async () => {
    const e = await semer();
    const liste = await listerMembres(e.organizationId, { sansProprietaire: true });
    expect(liste.map((m) => m.membershipId)).toEqual([e.gerant]);
  });
});
