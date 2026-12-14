import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import { synchroniserDroits } from "@/db/droits";
import { installerEntreprise, PROPRIETAIRE, type Requete } from "@/db/installation";
import { auditLogs, memberships, postes, rolePermissions, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";

import { ouvrirBaseDeTest } from "./base";

/** Les droits que détient la session : changés test par test. */
const session = vi.hoisted(() => ({
  courante: { userId: "", organizationId: "", estProprietaire: false, tous: false },
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/dal", () => ({ exigerEntreprise: async () => session.courante }));
vi.mock("@/lib/droits/garde", async () => {
  const { presetRole, TOUS_LES_DROITS } = await import("@/lib/droits/catalogue");
  const droits = () => new Set(session.courante.tous ? TOUS_LES_DROITS : presetRole("gerant")!.droits);
  return {
    exigerDroit: async () => session.courante,
    droitsActifs: async () => droits(),
    droitsDuRoleCourant: async () => droits(),
  };
});

const { modifierDroitsRole, supprimerRole } = await import("@/app/(gestion)/membres/roles/actions");
const { rolesDeLEntreprise, droitsDuRoleId } = await import("@/lib/auth/roles");
const { rolesAttribuables } = await import("@/lib/auth/membres");

let db: typeof Db;
let fermer: () => Promise<void>;
let requete: Requete;
let org: string;
let user: string;

const synchroniser = () => synchroniserDroits(async (texte, valeurs) => ({ rows: await requete(texte, valeurs) }));

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  const client = (db as unknown as { $client: { query: (t: string, v?: unknown[]) => Promise<{ rows: Record<string, string>[] }> } }).$client;
  requete = async (texte, valeurs) => (await client.query(texte, valeurs)).rows;
  await synchroniser();
  await installerEntreprise(requete, { email: PROPRIETAIRE, nom: "Administrateur", motDePasse: "provisoire-2026" });
  [{ organization_id: org, user_id: user }] = await requete(`select organization_id, user_id from memberships where is_owner`);
});
afterAll(async () => fermer());

async function roleId(cle: string) {
  const [r] = await db.select({ id: roles.id }).from(roles).where(and(eq(roles.organizationId, org), eq(roles.key, cle)));
  return r?.id;
}

function formulaire(champs: Record<string, string | string[]>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(champs)) for (const x of [v].flat()) f.append(k, x);
  return f;
}

describe("rôles fournis : modifier et supprimer", () => {
  beforeEach(() => {
    session.courante = { userId: user, organizationId: org, estProprietaire: true, tous: true };
  });

  it("refuse à qui ne détient pas tous les droits, comme un gérant", async () => {
    session.courante = { ...session.courante, estProprietaire: false, tous: false };
    const id = (await roleId("secretaire"))!;
    const r = await modifierDroitsRole({}, formulaire({ roleId: id, droits: ["planning.utiliser"] }));
    expect(r.erreur).toMatch(/tous les droits/);
    await expect(supprimerRole(formulaire({ roleId: id }))).rejects.toThrow(/tous les droits/);
  });

  it("ne touche jamais au rôle de propriétaire", async () => {
    const id = (await roleId("proprietaire"))!;
    expect((await modifierDroitsRole({}, formulaire({ roleId: id, droits: ["planning.utiliser"] }))).erreur).toMatch(/propriétaire/);
    await expect(supprimerRole(formulaire({ roleId: id }))).rejects.toThrow(/propriétaire/);
  });

  it("modifie un rôle fourni : il devient composé, garde ses porteurs, et la synchronisation ne le recrée pas", async () => {
    const id = (await roleId("secretaire"))!;
    const porteur = newId();
    await db.insert(users).values({ id: porteur, fullName: "Awa", email: `${porteur}@maria-groupe.com` });
    await db.insert(memberships).values({ id: newId(), organizationId: org, userId: porteur, roleId: id, status: "actif" });

    const r = await modifierDroitsRole({}, formulaire({ roleId: id, droits: ["planning.utiliser", "courrier.enregistrer"] }));
    expect(r.erreur).toBeUndefined();

    const [ligne] = await db.select().from(roles).where(eq(roles.id, id));
    expect(ligne).toMatchObject({ key: "secretaire-modifie", isSystem: false, deletedAt: null });
    expect((await droitsDuRoleId(org, id)).sort()).toEqual(["courrier.enregistrer", "planning.utiliser"]);
    const accords = await db.select().from(rolePermissions).where(eq(rolePermissions.roleId, id));
    expect(accords).toHaveLength(2);

    await synchroniser();
    const visibles = await rolesDeLEntreprise(org);
    expect(visibles.filter((v) => v.nom === ligne.name)).toHaveLength(1);
    expect(visibles.find((v) => v.id === id)).toMatchObject({ systeme: false, membres: 1 });
    expect(visibles.some((v) => v.cle === "secretaire")).toBe(false);
    expect((await rolesAttribuables(org)).some((v) => v.cle === "secretaire")).toBe(false);

    // Modifié une seconde fois : un rôle composé comme un autre.
    expect((await modifierDroitsRole({}, formulaire({ roleId: id, droits: ["planning.utiliser"] }))).erreur).toBeUndefined();
    expect(await droitsDuRoleId(org, id)).toEqual(["planning.utiliser"]);
  });

  it("supprime un rôle fourni sans porteur ni poste ; la synchronisation ne le recrée pas", async () => {
    const id = (await roleId("magasinier")) ?? (await roleId("logistique"))!;
    await db.update(postes).set({ roleId: null }).where(eq(postes.roleId, id));
    await supprimerRole(formulaire({ roleId: id }));
    const [ligne] = await db.select().from(roles).where(eq(roles.id, id));
    expect(ligne.deletedAt).not.toBeNull();
    await synchroniser();
    const cle = ligne.key;
    expect((await rolesDeLEntreprise(org)).some((v) => v.cle === cle)).toBe(false);
    const journal = await db.select({ action: auditLogs.action }).from(auditLogs).where(eq(auditLogs.organizationId, org));
    expect(journal.map((j) => j.action)).toContain("role.fourni.supprimer");
  });

  it("refuse de supprimer un rôle fourni encore porté ou désigné par un poste", async () => {
    const porte = (await roleId("comptable"))!;
    const porteur = newId();
    await db.insert(users).values({ id: porteur, fullName: "Koffi", email: `${porteur}@maria-groupe.com` });
    await db.insert(memberships).values({ id: newId(), organizationId: org, userId: porteur, roleId: porte, status: "actif" });
    await expect(supprimerRole(formulaire({ roleId: porte }))).rejects.toThrow(/encore attribué/);

    // Un poste du référentiel qui le désigne le retient aussi.
    const designe = (await roleId("commercial"))!;
    const [poste] = await db.select({ id: postes.id }).from(postes).where(eq(postes.organizationId, org)).limit(1);
    await db.update(postes).set({ roleId: designe }).where(eq(postes.id, poste.id));
    await db.update(memberships).set({ roleId: porte }).where(eq(memberships.roleId, designe));
    await expect(supprimerRole(formulaire({ roleId: designe }))).rejects.toThrow(/poste/);
  });
});
