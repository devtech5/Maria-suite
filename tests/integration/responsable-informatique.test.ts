import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { synchroniserDroits } from "@/db/droits";
import { installerEntreprise, PROPRIETAIRE, type Requete } from "@/db/installation";
import { poserRolesDesPostes } from "@/db/roles-postes";
import { newId } from "@/lib/ids";

import { ouvrirBaseDeTest } from "./base";

/** Les instructions de la migration 0123, rejouées telles quelles. */
const instructions = readFileSync(resolve("./drizzle/0123_role_responsable_informatique.sql"), "utf8")
  .split("--> statement-breakpoint")
  .map((s) => s.trim())
  .filter(Boolean);

let db: typeof Db;
let fermer: () => Promise<void>;
let requete: Requete;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  const client = (db as unknown as { $client: { query: (t: string, v?: unknown[]) => Promise<{ rows: Record<string, string>[] }> } }).$client;
  requete = async (texte, valeurs) => (await client.query(texte, valeurs)).rows;
  await synchroniserDroits(async (texte, valeurs) => ({ rows: await requete(texte, valeurs) }));
  await installerEntreprise(requete, { email: PROPRIETAIRE, nom: "Administrateur", motDePasse: "provisoire-2026" });
});
afterAll(async () => fermer());

async function migrer() {
  for (const instruction of instructions) await requete(instruction);
}

describe("migration du rôle Responsable informatique", () => {
  it("installe le rôle fourni et relie le poste du service Informatique", async () => {
    await poserRolesDesPostes(db);
    const [poste] = await requete(
      `select r.key, r.is_system, s.code from postes p join roles r on r.id = p.role_id join services s on s.id = p.service_id
       where p.libelle = 'Responsable informatique'`,
    );
    expect(poste).toMatchObject({ key: "responsable_informatique", is_system: true, code: "DSI" });
  });

  it("fond un rôle composé du même nom dans le rôle fourni : comptes, poste et droits", async () => {
    // L'état d'avant : le poste ajouté par « + » a reçu un rôle composé, porté par un compte.
    const [{ organization_id: org }] = await requete(`select id as organization_id from organizations`);
    await requete(`delete from postes where libelle = 'Responsable informatique'`);
    await requete(`delete from roles where key = 'responsable_informatique'`);
    const compose = newId();
    const posteId = newId();
    const userId = newId();
    await requete(`insert into roles (id, organization_id, key, name, is_system) values ($1, $2, 'responsable-informatique', 'Responsable informatique', false)`, [compose, org]);
    await requete(`insert into role_permissions (role_id, permission_key) values ($1, 'parc_informatique.consulter')`, [compose]);
    await requete(`insert into postes (id, organization_id, libelle, ordre, role_id, role_propose_le) values ($1, $2, 'Responsable informatique', 90, $3, now())`, [posteId, org, compose]);
    await requete(`insert into users (id, full_name, email) values ($1, 'Support', 'support@maria-groupe.com')`, [userId]);
    await requete(`insert into memberships (id, organization_id, user_id, role_id) values ($1, $2, $3, $4)`, [newId(), org, userId, compose]);

    await migrer();
    await migrer();

    const roles = await requete(`select key from roles where name = 'Responsable informatique' order by key`);
    expect(roles.map((r) => r.key)).toEqual(["responsable_informatique"]);
    const [compte] = await requete(`select r.key from memberships m join roles r on r.id = m.role_id where m.user_id = $1`, [userId]);
    expect(compte.key).toBe("responsable_informatique");
    const postes = await requete(`select p.id, r.key from postes p join roles r on r.id = p.role_id where lower(p.libelle) = 'responsable informatique'`);
    expect(postes).toEqual([{ id: posteId, key: "responsable_informatique" }]);
    expect(await requete(`select 1 from role_permissions where role_id = $1`, [compose])).toEqual([]);
  });
});
