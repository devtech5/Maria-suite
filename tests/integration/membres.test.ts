import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import { auditLogs, employees, memberships, roles, sessions, users } from "@/db/schema";
import { newId } from "@/lib/ids";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

/** La session que voient les actions : changée test par test. */
const session = vi.hoisted(() => ({
  bilanFerme: false,
  courante: { userId: "", organizationId: "", estProprietaire: false } as {
    userId: string;
    organizationId: string;
    estProprietaire: boolean;
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/dal", () => ({ exigerEntreprise: async () => session.courante }));
vi.mock("@/lib/droits/garde", async () => {
  const { presetRole, TOUS_LES_DROITS } = await import("@/lib/droits/catalogue");
  return {
    refusDroit: async () => null,
    bilanFerme: async () => session.bilanFerme,
    auditFerme: async () => false,
    exigerDroit: async () => session.courante,
    // Le propriétaire détient tout ; un autre compte, les droits du gérant.
    droitsDuRoleCourant: async () => new Set(session.courante.estProprietaire ? TOUS_LES_DROITS : presetRole("gerant")!.droits),
  };
});

const { ajouterMembre, basculerEntreeMenu, supprimerMembre } = await import("@/app/(gestion)/membres/actions");
const { ficheAcces } = await import("@/lib/auth/acces");
const { collaborateursSansAcces, listerMembres, rattachementDe } = await import("@/lib/auth/membres");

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

  const employeeId = newId();
  await db.insert(employees).values({
    id: employeeId, organizationId, matricule: `S-${employeeId}`, nom: "Fabrice Kouakou", poste: "Gérant",
    debut: "2026-01-01", userId: gerantId, emailProfessionnel: email,
  });

  return { organizationId, proprietaireId, proprietaire, gerantId, gerant, email, roleGerant, employeeId };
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
    donnees.set("employeeId", e.employeeId);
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

describe("nouvel accès depuis le personnel", () => {
  it("prend le nom de la fiche et y rattache le compte", async () => {
    const e = await semer();
    session.courante = { userId: e.proprietaireId, organizationId: e.organizationId, estProprietaire: true };
    const ficheId = newId();
    await db.insert(employees).values({
      id: ficheId, organizationId: e.organizationId, matricule: `S-${ficheId}`, nom: "Awa Koné", poste: "Secrétaire", debut: "2026-02-01",
    });
    expect((await collaborateursSansAcces(e.organizationId)).map((c) => c.employeeId)).toEqual([ficheId]);

    const donnees = new FormData();
    donnees.set("employeeId", ficheId);
    donnees.set("email", `awa-${ficheId}@maria-groupe.com`);
    donnees.set("roleId", e.roleGerant);
    const r = await ajouterMembre({}, donnees);
    expect(r.ajoute).toBe("Awa Koné");

    const [fiche] = await db.select().from(employees).where(eq(employees.id, ficheId));
    const [compte] = await db.select().from(users).where(eq(users.id, fiche.userId!));
    expect(compte.fullName).toBe("Awa Koné");
    expect(await collaborateursSansAcces(e.organizationId)).toEqual([]);

    // Une seconde fois : refusé, elle a déjà son accès.
    expect((await ajouterMembre({}, donnees)).erreur).toMatch(/déjà un accès/);
  });

  it("n'attribue pas un rôle plus large que celui qui l'attribue", async () => {
    const e = await semer();
    const informatique = newId();
    await db.insert(roles).values({ id: informatique, organizationId: e.organizationId, key: "responsable_informatique", name: "Responsable informatique" });
    const ficheId = newId();
    await db.insert(employees).values({
      id: ficheId, organizationId: e.organizationId, matricule: `S-${ficheId}`, nom: "Yao Support", poste: "Responsable informatique", debut: "2026-01-01",
    });
    const donnees = new FormData();
    donnees.set("employeeId", ficheId);
    donnees.set("email", `yao-${ficheId}@maria-groupe.com`);
    donnees.set("roleId", informatique);

    // Le gérant n'a pas les paramètres de l'entreprise, que ce rôle ouvre.
    session.courante = { userId: e.gerantId, organizationId: e.organizationId, estProprietaire: false };
    expect((await ajouterMembre({}, donnees)).erreur).toMatch(/droits que vous n'avez pas/);

    session.courante = { userId: e.proprietaireId, organizationId: e.organizationId, estProprietaire: true };
    expect((await ajouterMembre({}, donnees)).ajoute).toBe("Yao Support");
  });

  it("refuse une fiche d'une autre entreprise", async () => {
    const e = await semer();
    const autre = await semer();
    session.courante = { userId: e.proprietaireId, organizationId: e.organizationId, estProprietaire: true };
    const donnees = new FormData();
    donnees.set("employeeId", autre.employeeId);
    donnees.set("email", `x-${newId()}@maria-groupe.com`);
    donnees.set("roleId", e.roleGerant);
    expect((await ajouterMembre({}, donnees)).erreur).toMatch(/personnel en poste/);
  });
});

describe("liste vue par un gérant", () => {
  it("ne montre pas le propriétaire", async () => {
    const e = await semer();
    const liste = await listerMembres(e.organizationId, { sansProprietaire: true });
    expect(liste.map((m) => m.membershipId)).toEqual([e.gerant]);
  });
});

describe("menu d'un compte, entrée par entrée", () => {
  beforeEach(() => {
    session.courante = { userId: "", organizationId: "", estProprietaire: false };
  });

  it("masque puis rend une entrée, sans doublon, et le trace", async () => {
    const e = await semer();
    session.courante = { userId: e.proprietaireId, organizationId: e.organizationId, estProprietaire: true };

    expect((await basculerEntreeMenu(e.gerant, "/securite", true)).ok).toBe(true);
    expect((await basculerEntreeMenu(e.gerant, "/securite", true)).ok).toBe(true);
    expect((await basculerEntreeMenu(e.gerant, "/courrier/mon-courrier", true)).ok).toBe(true);
    expect((await ficheAcces(e.organizationId, e.gerant))!.entreesMasquees).toEqual(["/securite", "/courrier/mon-courrier"]);

    expect((await basculerEntreeMenu(e.gerant, "/securite", false)).ok).toBe(true);
    expect((await ficheAcces(e.organizationId, e.gerant))!.entreesMasquees).toEqual(["/courrier/mon-courrier"]);

    const traces = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.organizationId, e.organizationId), eq(auditLogs.action, "membre.menu")));
    expect(traces).toHaveLength(4);
  });

  it("refuse une entrée inconnue, l'administration, le propriétaire et soi-même", async () => {
    const e = await semer();
    session.courante = { userId: e.proprietaireId, organizationId: e.organizationId, estProprietaire: true };
    expect((await basculerEntreeMenu(e.gerant, "/n-existe-pas", true)).ok).toBe(false);
    expect((await basculerEntreeMenu(e.gerant, "/membres", true)).ok).toBe(false);
    expect((await basculerEntreeMenu(e.proprietaire, "/securite", true)).ok).toBe(false);

    session.courante = { userId: e.gerantId, organizationId: e.organizationId, estProprietaire: false };
    expect((await basculerEntreeMenu(e.gerant, "/securite", true)).ok).toBe(false);
    expect((await ficheAcces(e.organizationId, e.gerant))!.entreesMasquees).toEqual([]);
  });

  it("ne touche pas le compte d'une autre entreprise", async () => {
    const e = await semer();
    const autre = await semer();
    session.courante = { userId: e.proprietaireId, organizationId: e.organizationId, estProprietaire: true };
    expect((await basculerEntreeMenu(autre.gerant, "/securite", true)).ok).toBe(false);
    expect((await ficheAcces(autre.organizationId, autre.gerant))!.entreesMasquees).toEqual([]);
  });
});

describe("nouvel accès d'un associé", () => {
  async function preparer(proprietaire = true) {
    const e = await semer();
    session.courante = { userId: proprietaire ? e.proprietaireId : e.gerantId, organizationId: e.organizationId, estProprietaire: proprietaire };
    const roleAssocie = newId();
    await db.insert(roles).values({ id: roleAssocie, organizationId: e.organizationId, key: "associe", name: "Associé(e)", isSystem: true });
    const demander = (champs: Record<string, string> = {}) => {
      const donnees = new FormData();
      const saisie = { sansFiche: "1", nom: "Associé Un", email: `associe-${roleAssocie}@maria-groupe.com`, roleId: roleAssocie, ...champs };
      for (const [cle, valeur] of Object.entries(saisie)) donnees.set(cle, valeur);
      return ajouterMembre({}, donnees);
    };
    return { ...e, demander };
  }

  it("s'ouvre sans fiche au personnel", async () => {
    const e = await preparer();
    const avant = await db.select().from(employees).where(eq(employees.organizationId, e.organizationId));
    const r = await e.demander();
    expect(r).toMatchObject({ ajoute: "Associé Un", motDePasse: expect.any(String) });
    expect((await listerMembres(e.organizationId)).find((m) => m.nom === "Associé Un")).toMatchObject({ statut: "actif", roleNom: "Associé(e)" });
    expect(await db.select().from(employees).where(eq(employees.organizationId, e.organizationId))).toEqual(avant);
    // Deux fois la même adresse : un seul accès.
    expect((await e.demander()).erreur).toMatch(/déjà un accès/);
  });

  it("n'ouvre aucun autre rôle sans fiche, ni l'adresse d'un collaborateur, ni une adresse extérieure", async () => {
    const e = await preparer();
    expect((await e.demander({ roleId: e.roleGerant })).erreur).toMatch(/Seul un associé/);
    expect((await e.demander({ email: e.email })).erreur).toMatch(/Fabrice Kouakou/);
    expect((await e.demander({ email: "associe@exemple.test" })).erreur).toBeTruthy();
    expect((await e.demander({ nom: " " })).erreur).toMatch(/nom/);
  });

  it("se refuse à l'administrateur à qui la PDG a fermé le bilan", async () => {
    const e = await preparer();
    session.bilanFerme = true;
    const refus = (await e.demander()).erreur;
    session.bilanFerme = false;
    expect(refus).toMatch(/La PDG vous a retiré le bilan/);
  });

  it("se refuse à un gérant, qui n'a pas le bilan", async () => {
    const e = await preparer(false);
    expect((await e.demander()).erreur).toMatch(/droits que vous n'avez pas/);
  });
});
