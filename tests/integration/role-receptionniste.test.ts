import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { synchroniserDroits } from "@/db/droits";
import { installerEntreprise, PROPRIETAIRE, type Requete } from "@/db/installation";
import { poserRolesDesPostes } from "@/db/roles-postes";
import { postes, rolePermissions, roles } from "@/db/schema";
import { rolesAttribuables } from "@/lib/auth/membres";
import { DROITS_RECEPTION, droitsDuPoste } from "@/lib/droits/roles-postes";

import { ouvrirBaseDeTest } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let requete: Requete;
let org: string;

/** Rejoue la migration 0132 telle qu'elle partira en production. */
async function rejouerMigration() {
  const texte = readFileSync(resolve("./drizzle/0132_role_receptionniste.sql"), "utf8");
  for (const instruction of texte.split("--> statement-breakpoint")) await requete(instruction);
}

async function roleReceptionniste() {
  const [r] = await db
    .select({ id: roles.id, cle: roles.key, nom: roles.name, systeme: roles.isSystem })
    .from(postes)
    .innerJoin(roles, eq(roles.id, postes.roleId))
    .where(and(eq(postes.organizationId, org), eq(postes.libelle, "Réceptionniste"), isNull(roles.deletedAt)));
  return r;
}

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  const client = (db as unknown as { $client: { query: (t: string, v?: unknown[]) => Promise<{ rows: Record<string, string>[] }> } }).$client;
  requete = async (texte, valeurs) => (await client.query(texte, valeurs)).rows;
  await synchroniserDroits(async (texte, valeurs) => ({ rows: await requete(texte, valeurs) }));
  await installerEntreprise(requete, { email: PROPRIETAIRE, nom: "Administrateur", motDePasse: "provisoire-2026" });
  [{ organization_id: org }] = await requete(`select organization_id from memberships where is_owner`);
  await poserRolesDesPostes(db, org);
});
afterAll(async () => fermer());

describe("rôle Réceptionniste", () => {
  it("est un rôle composé, tiré du poste, aux droits du secrétariat", async () => {
    const r = await roleReceptionniste();
    expect(r).toMatchObject({ cle: "receptionniste", nom: "Réceptionniste", systeme: false });
    const accords = (await db.select({ cle: rolePermissions.permissionKey }).from(rolePermissions).where(eq(rolePermissions.roleId, r.id))).map((a) => a.cle);
    expect(accords.sort()).toEqual([...droitsDuPoste("Réceptionniste")].sort());
    // La main sur les présences, les congés et le planning de l'équipe.
    expect(accords).toEqual(expect.arrayContaining([...DROITS_RECEPTION]));
    expect((await rolesAttribuables(org)).some((x) => x.nom === "Réceptionniste")).toBe(true);
  });

  it("revient s'il avait été supprimé et son poste retiré", async () => {
    const r = await roleReceptionniste();
    await db.delete(rolePermissions).where(eq(rolePermissions.roleId, r.id));
    await db.delete(roles).where(eq(roles.id, r.id));
    await db.update(postes).set({ actif: false }).where(and(eq(postes.organizationId, org), eq(postes.libelle, "Réceptionniste")));
    await poserRolesDesPostes(db, org);
    expect(await roleReceptionniste()).toBeUndefined();

    await rejouerMigration();
    await poserRolesDesPostes(db, org);
    const revenu = await roleReceptionniste();
    expect(revenu).toMatchObject({ nom: "Réceptionniste", systeme: false });
    expect((await rolesAttribuables(org)).filter((x) => x.nom === "Réceptionniste")).toHaveLength(1);

    // Rejouée sur un rôle bien vivant, la migration ne change rien.
    await rejouerMigration();
    await poserRolesDesPostes(db, org);
    expect((await roleReceptionniste())?.id).toBe(revenu.id);
  });

  it("donne aux rôles Réceptionniste déjà en place les présences, congés et planning", async () => {
    const r = (await roleReceptionniste())!;
    await db.delete(rolePermissions).where(eq(rolePermissions.roleId, r.id));
    await db.insert(rolePermissions).values({ roleId: r.id, permissionKey: "planning.utiliser" });
    await rejouerMigration();
    const accords = (await db.select({ cle: rolePermissions.permissionKey }).from(rolePermissions).where(eq(rolePermissions.roleId, r.id))).map((a) => a.cle);
    // La migration 0132 pose les droits du 15 décembre ; ceux du 17 viennent de 0139.
    const de0132 = [
      "presences.consulter", "presences.gerer", "presences.pointage.administrer",
      "conges.valider", "conges.administrer", "conges.permission.administrer",
      "planning.equipe.consulter", "planning.gerer",
    ];
    expect(accords.sort()).toEqual(["planning.utiliser", ...de0132].sort());
    // Accorder lui est retiré le 30 décembre (0176) : elle saisit, le responsable décide.
    for (const d of de0132.filter((d) => d !== "conges.valider")) expect(DROITS_RECEPTION).toContain(d);
    expect(DROITS_RECEPTION).not.toContain("conges.valider");
  });

  it("rend la main entière sur Présences et Visiteurs (0141), même à un rôle qui l'avait perdue", async () => {
    const r = (await roleReceptionniste())!;
    await db.delete(rolePermissions).where(eq(rolePermissions.roleId, r.id));
    await db.insert(rolePermissions).values({ roleId: r.id, permissionKey: "planning.utiliser" });
    const texte = readFileSync(resolve("./drizzle/0141_droits_receptionniste_presences_visiteurs.sql"), "utf8");
    for (const instruction of texte.split("--> statement-breakpoint")) await requete(instruction);
    await requete(texte);
    const accords = (await db.select({ cle: rolePermissions.permissionKey }).from(rolePermissions).where(eq(rolePermissions.roleId, r.id))).map((a) => a.cle);
    const attendus = [
      "presences.consulter", "presences.gerer", "presences.pointage.administrer",
      "conges.demander", "conges.valider", "conges.administrer", "conges.permission.administrer",
      "visiteurs.accueillir", "visiteurs.annoncer", "visiteurs.superviser",
    ];
    expect(accords.sort()).toEqual(["planning.utiliser", ...attendus].sort());
    // Le rôle posé au démarrage les tient de sa famille de métier.
    for (const d of attendus.filter((d) => d !== "conges.valider")) expect(droitsDuPoste("Réceptionniste")).toContain(d);

    // 0176 : elle n'accorde plus, et garde tout le reste.
    const suite = readFileSync(resolve("./drizzle/0176_acces_organigramme.sql"), "utf8");
    for (const instruction of suite.split("--> statement-breakpoint")) await requete(instruction);
    const apres = (await db.select({ cle: rolePermissions.permissionKey }).from(rolePermissions).where(eq(rolePermissions.roleId, r.id))).map((a) => a.cle);
    expect(apres.sort()).toEqual(["planning.utiliser", ...attendus.filter((d) => d !== "conges.valider")].sort());
  });
});
