import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import { auditLogs, memberships, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

/** Le compte en cours, changé test par test. Les droits, eux, passent par la vraie garde. */
const etat = vi.hoisted(() => ({ session: {} as Record<string, unknown> }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/auth/dal", () => ({ exigerEntreprise: async () => etat.session }));

const { comptesBilan, sessionBilan } = await import("@/modules/bilan/acces");
const { deciderAcces } = await import("@/modules/bilan/actions");
const { bilanFerme, peut } = await import("@/lib/droits/garde");
const { utilisateursAyantDroit } = await import("@/lib/droits/destinataires");

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let proprietaire: string;
const comptes: Record<string, { userId: string; roleId: string; cle: string }> = {};

async function compte(cle: string) {
  const [userId, roleId] = [newId(), newId()];
  await db.insert(users).values({ id: userId, fullName: `Compte ${cle}`, email: `${userId}@exemple.test` });
  await db.insert(roles).values({ id: roleId, organizationId: org, key: cle, name: cle });
  await db.insert(memberships).values({ organizationId: org, userId, roleId, status: "actif" });
  comptes[cle] = { userId, roleId, cle };
}
const en = (cle: string) => {
  const c = comptes[cle];
  etat.session = { organizationId: org, userId: c.userId, roleId: c.roleId, roleCle: c.cle, estProprietaire: cle === "proprietaire", entreesMasquees: [] };
};
const voient = async () => (await comptesBilan(org)).filter((c) => c.ouvert).map((c) => c.role).sort();

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: proprietaire } = await semerEntreprise(db));
  const roleId = newId();
  await db.insert(roles).values({ id: roleId, organizationId: org, key: "proprietaire", name: "proprietaire" });
  await db.insert(memberships).values({ organizationId: org, userId: proprietaire, roleId, status: "actif", isOwner: true });
  comptes.proprietaire = { userId: proprietaire, roleId, cle: "proprietaire" };
  for (const cle of ["gerant", "associe", "responsable_informatique"]) await compte(cle);
});
afterAll(async () => fermer());

describe("l'accès au bilan", () => {
  it("se règle par le propriétaire tant que la PDG n'a pas de compte, puis par elle seule", async () => {
    en("proprietaire");
    expect((await sessionBilan()).regler).toBe(true);
    await compte("pdg");
    // Le droit de la PDG vient de son rôle composé.
    const { permissions, rolePermissions } = await import("@/db/schema");
    await db.insert(permissions).values({ key: "bilan.consulter", moduleKey: "bilan", label: "Bilan" }).onConflictDoNothing();
    await db.insert(rolePermissions).values({ roleId: comptes.pdg.roleId, permissionKey: "bilan.consulter" });
    expect((await sessionBilan()).regler).toBe(false);
    expect(await deciderAcces(comptes.gerant.userId, true)).toMatchObject({ ok: false });
    en("pdg");
    expect((await sessionBilan()).regler).toBe(true);
    expect(await voient()).toEqual(["associe", "pdg", "proprietaire", "responsable_informatique"]);
  });

  it("s'ouvre au gérant et se ferme à l'administrateur, pour de vrai", async () => {
    en("pdg");
    expect(await deciderAcces(comptes.gerant.userId, true)).toMatchObject({ ok: true });
    expect(await deciderAcces(proprietaire, false)).toMatchObject({ ok: true });
    expect(await voient()).toEqual(["associe", "gerant", "pdg", "responsable_informatique"]);

    en("gerant");
    expect(await peut("bilan.consulter")).toBe(true);
    expect((await sessionBilan()).regler).toBe(false);
    en("proprietaire");
    expect([await peut("bilan.consulter"), await bilanFerme(), await peut("organisation.membre.gerer")]).toEqual([false, true, true]);
    // Il ne se le rouvre pas.
    expect(await deciderAcces(proprietaire, true)).toMatchObject({ ok: false });
    expect((await utilisateursAyantDroit(org, "bilan.consulter")).sort()).toEqual([comptes.associe, comptes.gerant, comptes.pdg, comptes.responsable_informatique].map((c) => c.userId).sort());

    en("pdg");
    expect(await deciderAcces(proprietaire, true)).toMatchObject({ ok: true });
    en("proprietaire");
    expect(await peut("bilan.consulter")).toBe(true);
    expect(await db.select().from(auditLogs).where(and(eq(auditLogs.organizationId, org), eq(auditLogs.action, "bilan.acces")))).toHaveLength(3);
  });

  it("ne se ferme pas à la PDG, ni à un inconnu", async () => {
    en("pdg");
    expect(await deciderAcces(comptes.pdg.userId, false)).toMatchObject({ ok: false });
    expect(await deciderAcces(newId(), true)).toMatchObject({ ok: false });
  });
});
