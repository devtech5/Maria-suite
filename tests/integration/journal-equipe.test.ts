import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import { auditLogs, employees, memberships, permissions, rolePermissions, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

const etat = vi.hoisted(() => ({ session: {} as Record<string, unknown> }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/auth/dal", () => ({ exigerEntreprise: async () => etat.session }));

const { accesJournal } = await import("@/lib/journal-acces");
const { acteursJournal, lireJournal, PAR_PAGE, presences } = await import("@/lib/journal-requetes");
const { demanderBon } = await import("@/modules/tresorerie/actions");
const { demanderCommandeInterne } = await import("@/modules/tresorerie/actions-commandes-internes");

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
const p: Record<string, { userId: string; fiche: string; roleId: string }> = {};

const BUREAU: [string, string | null, string | null][] = [
  ["pdg", null, "organisation.journal.consulter"],
  ["comptable", "pdg", null],
  ["reception", "comptable", null],
  ["assistant", "pdg", "organisation.journal.equipe"],
  ["projet", "assistant", null],
  ["technicien", "projet", null],
];
const en = (cle: string, entreesMasquees: string[] = []) => {
  etat.session = { organizationId: org, userId: p[cle].userId, roleId: p[cle].roleId, roleCle: cle, estProprietaire: false, entreesMasquees };
};
const toutLire = async (filtres = {}) => {
  const a = (await accesJournal())!;
  return lireJournal(a.organizationId, filtres, 1, PAR_PAGE, a.portee);
};

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  await db.insert(permissions).values(["organisation.journal.consulter", "organisation.journal.equipe"].map((key) => ({ key, moduleKey: "organisation", label: key }))).onConflictDoNothing();
  for (const [cle, superieur, droit] of BUREAU) {
    const [userId, roleId, fiche] = [newId(), newId(), newId()];
    await db.insert(users).values({ id: userId, fullName: cle, email: `${userId}@exemple.test` });
    await db.insert(roles).values({ id: roleId, organizationId: org, key: cle, name: cle });
    if (droit) await db.insert(rolePermissions).values({ roleId, permissionKey: droit });
    await db.insert(memberships).values({ organizationId: org, userId, roleId, status: "actif" });
    await db.insert(employees).values({ id: fiche, organizationId: org, matricule: `T-${cle}`, nom: cle, poste: cle, debut: "2026-01-01", userId, superieurId: superieur ? p[superieur].fiche : null });
    p[cle] = { userId, fiche, roleId };
    await db.insert(auditLogs).values([
      { organizationId: org, userId, action: "connexion.reussie", entityType: "session" },
      { organizationId: org, userId, action: "personnel.modifier", entityType: "employe", before: { salaire: 111222 }, after: { salaire: 333444 } },
    ]);
  }
});
afterAll(async () => fermer());

describe("journal de l'équipe", () => {
  it("montre à l'assistant(e) son équipe à tous les niveaux, et personne d'autre", async () => {
    en("assistant");
    const { portee } = (await accesJournal())!;
    const j = await toutLire();
    expect([...new Set(j.lignes.map((l) => l.acteur))].sort()).toEqual(["projet", "technicien"]);
    expect(j.total).toBe(4);
    expect(j.parCategorie.connexion).toBe(2);
    expect((await presences(org, portee)).map((x) => x.nom)).toEqual(["projet", "technicien"]);
    expect((await acteursJournal(org, portee)).map((x) => x.nom)).toEqual(["projet", "technicien"]);
  });

  it("ne laisse sortir ni le détail, ni par la recherche, ni par le filtre d'une personne", async () => {
    en("assistant");
    expect((await toutLire()).lignes.every((l) => l.avant === null && l.apres === null)).toBe(true);
    expect((await toutLire({ recherche: "333444" })).total).toBe(0);
    expect((await toutLire({ recherche: "techn" })).total).toBe(2);
    expect((await toutLire({ membre: p.comptable.userId })).total).toBe(0);
  });

  it("garde le journal entier à la direction, rien aux autres", async () => {
    en("pdg");
    expect((await toutLire()).total).toBe(12);
    expect((await toutLire({ recherche: "333444" })).total).toBe(6);
    for (const cle of ["comptable", "reception", "projet"]) {
      en(cle);
      expect(await accesJournal(), cle).toBeNull();
    }
  });

  it("ne montre rien à qui n'a pas d'équipe", async () => {
    expect((await lireJournal(org, {}, 1, PAR_PAGE, [])).total).toBe(0);
  });
});

describe("migration 0178", () => {
  it("pose le droit sur les rôles de l'assistant(e) et de la PDG déjà en place, deux fois sans mal", async () => {
    const texte = readFileSync(resolve("./drizzle/0178_journal_equipe.sql"), "utf8");
    const ids: Record<string, string> = {};
    for (const key of ["assistant-de-direction", "assistant-modifie-2", "assistant-comptable", "gerant-modifie"]) {
      ids[key] = newId();
      await db.insert(roles).values({ id: ids[key], organizationId: org, key, name: key });
    }
    for (let i = 0; i < 2; i++) for (const instruction of texte.split("--> statement-breakpoint")) await db.execute(sql.raw(instruction));
    const portent = new Set((await db.execute<{ role_id: string }>(sql`select role_id from role_permissions where permission_key = 'organisation.journal.equipe'`)).map((l) => l.role_id));
    expect(portent).toEqual(new Set([ids["assistant-de-direction"], ids["assistant-modifie-2"], p.pdg.roleId, p.assistant.roleId]));
  });
});

describe("bons de caisse masqués à la réceptionniste", () => {
  it("refuse la demande, même envoyée depuis un autre écran", async () => {
    en("reception", ["/tresorerie", "/tresorerie/caisse"]);
    expect(await demanderBon(new FormData())).toMatchObject({ ok: false, message: "Votre compte n'ouvre pas les bons de caisse." });
    expect(await demanderCommandeInterne(new FormData())).toMatchObject({ ok: false, message: "Votre compte n'ouvre pas les bons de commande internes." });
    en("comptable");
    expect((await demanderBon(new FormData())).message).not.toContain("n'ouvre pas");
  });
});
