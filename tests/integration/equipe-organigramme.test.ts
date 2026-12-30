import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { db as Db } from "@/db";
import { conges, employees, memberships, notifications, permissions, rolePermissions, roles, users } from "@/db/schema";
import { newId } from "@/lib/ids";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

/** Le compte en cours, changé test par test. Les droits passent par la vraie garde. */
const etat = vi.hoisted(() => ({ session: {} as Record<string, unknown> }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: () => undefined }));
vi.mock("@/lib/auth/dal", () => ({ exigerEntreprise: async () => etat.session }));

const { annulerConge, deciderConge, demanderConge } = await import("@/modules/presences/actions");
const { compteDuSuperieur, equipeDe } = await import("@/modules/personnes/equipe");
const { etatValidations } = await import("@/modules/validations/requetes");
const { CATEGORIES_VALIDATION } = await import("@/modules/validations/regles");

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
const p: Record<string, { userId: string; fiche: string; roleId: string }> = {};

/** L'organigramme du bureau : [poste, supérieur, droits en plus de demander]. */
const BUREAU: [string, string | null, string[]][] = [
  ["pdg", null, ["conges.valider"]],
  ["comptable", "pdg", []],
  ["assistant", "pdg", []],
  ["projet", "assistant", []],
  ["reception", "assistant", ["conges.administrer"]],
  ["technicien", "projet", []],
];
const en = (cle: string) => {
  etat.session = { organizationId: org, userId: p[cle].userId, roleId: p[cle].roleId, roleCle: cle, estProprietaire: false, entreesMasquees: [] };
};
let jour = 1;
/** Une demande de congé sans solde, chaque fois sur un autre mois. */
async function demande(auteur: string, pour?: string) {
  en(auteur);
  const d = new FormData();
  jour += 1;
  const date = `2027-${String(jour).padStart(2, "0")}-10`;
  for (const [k, v] of Object.entries({ nature: "sans_solde", debut: date, fin: date })) d.set(k, v);
  if (pour) d.set("employeeId", p[pour].fiche);
  const r = await demanderConge(d);
  const [c] = await db.select().from(conges).where(eq(conges.debut, date));
  return { r, c };
}

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org } = await semerEntreprise(db));
  await db.insert(permissions).values(["conges.demander", "conges.valider", "conges.administrer"].map((key) => ({ key, moduleKey: "presences", label: key }))).onConflictDoNothing();
  for (const [cle, superieur, droits] of BUREAU) {
    const [userId, roleId, fiche] = [newId(), newId(), newId()];
    await db.insert(users).values({ id: userId, fullName: cle, email: `${userId}@exemple.test` });
    await db.insert(roles).values({ id: roleId, organizationId: org, key: cle, name: cle });
    await db.insert(rolePermissions).values(["conges.demander", ...droits].map((permissionKey) => ({ roleId, permissionKey })));
    await db.insert(memberships).values({ organizationId: org, userId, roleId, status: "actif" });
    await db.insert(employees).values({ id: fiche, organizationId: org, matricule: `T-${cle}`, nom: cle, poste: cle, debut: "2026-01-01", userId, superieurId: superieur ? p[superieur].fiche : null });
    p[cle] = { userId, fiche, roleId };
  }
});
afterAll(async () => fermer());

describe("chaque supérieur décide pour son équipe", () => {
  it("prend l'équipe à tous les niveaux, sans soi-même ni les collègues", async () => {
    const noms = async (cle: string) => [...(await equipeDe(org, p[cle].userId)).fiches].map((f) => Object.keys(p).find((k) => p[k].fiche === f)!).sort();
    expect(await noms("assistant")).toEqual(["projet", "reception", "technicien"]);
    expect(await noms("projet")).toEqual(["technicien"]);
    expect(await noms("comptable")).toEqual([]);
    expect(await compteDuSuperieur(org, p.comptable.fiche)).toBe(p.pdg.userId);
  });

  it("s'arrête sur une boucle ancienne", async () => {
    await db.update(employees).set({ superieurId: p.technicien.fiche }).where(eq(employees.id, p.pdg.fiche));
    expect((await equipeDe(org, p.projet.userId)).comptes.has(p.projet.userId)).toBe(false);
    await db.update(employees).set({ superieurId: null }).where(eq(employees.id, p.pdg.fiche));
  });

  it("prévient le supérieur, qui accorde ; l'assistant(e) aussi, au-dessus de lui", async () => {
    const a = await demande("technicien");
    expect(a.r.ok, a.r.message).toBe(true);
    expect((await db.select().from(notifications).where(eq(notifications.userId, p.projet.userId))).length).toBe(1);
    en("projet");
    expect(await deciderConge(a.c.id, "approuve", null)).toMatchObject({ ok: true });

    const b = await demande("technicien");
    en("assistant");
    expect(await deciderConge(b.c.id, "refuse", "Chantier en cours")).toMatchObject({ ok: true });
  });

  it("refuse hors de l'équipe : la comptable ne dépend que de la PDG, personne ne décide pour soi", async () => {
    const { c } = await demande("comptable");
    for (const cle of ["assistant", "projet", "reception", "comptable"]) {
      en(cle);
      expect((await deciderConge(c.id, "approuve", null)).ok, cle).toBe(false);
    }
    en("assistant");
    expect((await annulerConge(c.id)).ok).toBe(false);
    en("pdg");
    expect((await deciderConge(c.id, "approuve", null)).ok).toBe(true);
  });

  it("la réception saisit une demande que le responsable décide ; un supérieur saisit un congé accordé", async () => {
    const saisie = await demande("reception", "technicien");
    expect(saisie.r.ok, saisie.r.message).toBe(true);
    expect(saisie.c.statut).toBe("demande");
    en("reception");
    expect((await deciderConge(saisie.c.id, "approuve", null)).ok).toBe(false);

    expect((await demande("projet", "technicien")).c.statut).toBe("approuve");
    expect((await demande("projet", "comptable")).r.ok).toBe(false);
  });

  it("borne les validations à l'équipe", async () => {
    await demande("comptable");
    const categorie = CATEGORIES_VALIDATION.filter((c) => c.cle === "conges");
    const [tout] = await etatValidations(org, categorie);
    const [siens] = await etatValidations(org, categorie, 4, new Map([["conges", (await equipeDe(org, p.projet.userId)).fiches]]));
    expect([tout.enAttente, siens.enAttente, siens.dernieres.length]).toEqual([2, 1, 1]);
  });
});
