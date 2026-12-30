import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { auditLogs, projets } from "@/db/schema";
import { creerProjetDans, modifierProjetDans } from "@/modules/projets/creation";
import { listerProjets } from "@/modules/projets/requetes";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
});
afterAll(async () => fermer());

const vue = async (id: string) => (await listerProjets(org)).find((p) => p.id === id)!;

describe("date de clôture d'un projet", () => {
  it("suit la fin réelle, corrigeable, et la date d'annulation", async () => {
    const { id } = await db.transaction((tx) => creerProjetDans(tx, org, { nom: "Villas", debut: "2025-06-01" }, user));
    expect((await vue(id)).closLe).toBeNull();
    await expect(db.transaction((tx) => modifierProjetDans(tx, org, id, { termineLe: "2025-12-20" }, user))).rejects.toThrow("Seul un projet terminé");

    await db.transaction((tx) => modifierProjetDans(tx, org, id, { statut: "termine" }, user));
    await db.transaction((tx) => modifierProjetDans(tx, org, id, { termineLe: "2025-12-20" }, user));
    expect(await vue(id)).toMatchObject({ closLe: "2025-12-20", termineLe: "2025-12-20", debut: "2025-06-01" });
    await expect(db.transaction((tx) => modifierProjetDans(tx, org, id, { termineLe: "2025-05-01" }, user))).rejects.toThrow("précède le début");
    await expect(db.transaction((tx) => modifierProjetDans(tx, org, id, { termineLe: "2999-01-01" }, user))).rejects.toThrow("à venir");

    // Annulé en décembre puis retouché en janvier : c'est la décision qui date la clôture.
    await db.transaction((tx) => modifierProjetDans(tx, org, id, { statut: "annule" }, user));
    await db.update(auditLogs).set({ createdAt: new Date("2025-12-30T10:00:00Z") }).where(eq(auditLogs.entityId, id));
    await db.transaction((tx) => modifierProjetDans(tx, org, id, { budget: 5_000 }, user));
    expect((await vue(id)).closLe).toBe("2025-12-30");

    await db.transaction((tx) => modifierProjetDans(tx, org, id, { statut: "en_cours" }, user));
    expect((await vue(id)).closLe).toBeNull();
    expect(await db.select().from(projets)).toHaveLength(1);
  });
});
