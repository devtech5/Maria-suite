import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { synchroniserDroits } from "@/db/droits";
import { organizations, postes, rolePermissions, roles } from "@/db/schema";
import { droitsDuPoste } from "@/lib/droits/roles-postes";
import { newId } from "@/lib/ids";

import { ouvrirBaseDeTest } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
const org = newId();
const base = droitsDuPoste("Ménagère");

/** Rejoue la migration 0177 telle qu'elle partira en production. */
const rejouer = async () => {
  const client = (db as unknown as { $client: { query: (t: string) => Promise<unknown> } }).$client;
  for (const i of readFileSync(resolve("./drizzle/0177_droits_postes_direction.sql"), "utf8").split("--> statement-breakpoint")) await client.query(i);
};
/** Un rôle né d'un poste que personne ne reconnaissait : le compte de base. */
async function roleNe(cle: string, nom: string, droits: readonly string[]) {
  const id = newId();
  await db.insert(roles).values({ id, organizationId: org, key: cle, name: nom, isSystem: false });
  await db.insert(postes).values({ organizationId: org, libelle: nom, roleId: id, roleProposeLe: new Date() });
  await db.insert(rolePermissions).values(droits.map((permissionKey) => ({ roleId: id, permissionKey })));
  return id;
}
const droitsDe = async (id: string) => (await db.select({ cle: rolePermissions.permissionKey }).from(rolePermissions).where(eq(rolePermissions.roleId, id))).map((d) => d.cle).sort();

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  const client = (db as unknown as { $client: { query: (t: string, v?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }> } }).$client;
  await synchroniserDroits(async (texte, valeurs) => ({ rows: (await client.query(texte, valeurs)).rows }) as never);
  await db.insert(organizations).values({ id: org, name: "Essai", slug: "essai" });
});
afterAll(async () => fermer());

describe("droits des postes de direction déjà enregistrés", () => {
  it("donne sa famille au rôle resté au compte de base, une fois pour toutes", async () => {
    const ids = { DRH: await roleNe("drh", "DRH", base), "Directeur technique": await roleNe("directeur-technique", "Directeur technique", base), DSI: await roleNe("dsi", "DSI", base), RSI: await roleNe("rsi", "RSI", base) };
    await rejouer();
    await rejouer();
    for (const [poste, id] of Object.entries(ids)) expect(await droitsDe(id), poste).toEqual([...droitsDuPoste(poste)].sort());
  });

  it("ne touche ni un rôle composé à la main, ni un autre métier", async () => {
    const compose = await roleNe("directrice-technique", "Directrice technique", [...base, "tresorerie.consulter"]);
    const autre = await roleNe("menagere", "Ménagère", base);
    await rejouer();
    expect(await droitsDe(compose)).toEqual([...base, "tresorerie.consulter"].sort());
    expect(await droitsDe(autre)).toEqual([...base].sort());
  });
});
