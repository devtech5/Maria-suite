import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { synchroniserDroits } from "@/db/droits";
import { installerEntreprise, PROPRIETAIRE, type Requete } from "@/db/installation";
import { poserRolesDesPostes } from "@/db/roles-postes";
import { postes, rolePermissions, roles } from "@/db/schema";
import { rolesAttribuables } from "@/lib/auth/membres";
import { droitsDuPoste, roleDuPoste } from "@/lib/droits/roles-postes";
import { newId } from "@/lib/ids";
import { POSTES_DE_DEPART } from "@/modules/personnes/postes";
import { ajouterPostePour, basculerPostePour, renommerPostePour } from "@/modules/personnes/referentiel-postes";

import { ouvrirBaseDeTest } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let requete: Requete;
let organizationId: string;
let userId: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  const client = (db as unknown as { $client: { query: (t: string, v?: unknown[]) => Promise<{ rows: Record<string, string>[] }> } }).$client;
  requete = async (texte, valeurs) => (await client.query(texte, valeurs)).rows;
  await synchroniserDroits(async (texte, valeurs) => ({ rows: await requete(texte, valeurs) }));
  await installerEntreprise(requete, { email: PROPRIETAIRE, nom: "Administrateur", motDePasse: "provisoire-2026" });
  [{ organization_id: organizationId, user_id: userId }] = await requete(`select organization_id, user_id from memberships where is_owner`);
});
afterAll(async () => fermer());

async function roleDe(libelle: string) {
  const [ligne] = await db
    .select({ roleId: postes.roleId, propose: postes.roleProposeLe, cle: roles.key, nom: roles.name, systeme: roles.isSystem })
    .from(postes)
    .leftJoin(roles, eq(roles.id, postes.roleId))
    .where(and(eq(postes.organizationId, organizationId), eq(postes.libelle, libelle)));
  return ligne;
}

async function droitsDuRole(roleId: string) {
  return (await db.select({ cle: rolePermissions.permissionKey }).from(rolePermissions).where(eq(rolePermissions.roleId, roleId)))
    .map((d) => d.cle)
    .sort();
}

describe("un rôle par poste de travail", () => {
  it("pose un rôle composé par poste, et rattache les postes aux rôles fournis du même métier", async () => {
    const composes = POSTES_DE_DEPART.filter((p) => roleDuPoste(p).genre === "compose");
    expect(await poserRolesDesPostes(db)).toBe(composes.length);

    const architecte = await roleDe("Architecte");
    expect(architecte).toMatchObject({ cle: "architecte", nom: "Architecte", systeme: false });
    expect(await droitsDuRole(architecte.roleId!)).toEqual([...droitsDuPoste("Architecte")].sort());

    expect(await roleDe("Commercial(e)")).toMatchObject({ cle: "commercial", systeme: true });
    expect(await roleDe("Responsable des ressources humaines")).toMatchObject({ cle: "responsable_rh" });
    // Le stock est coupé à la naissance : pas de magasinier fourni, le poste attend qu'il rouvre.
    expect(await roleDe("Magasinier(ère)")).toMatchObject({ roleId: null, propose: null });

    const liste = await rolesAttribuables(organizationId);
    expect(liste.find((r) => r.nom === "Architecte")).toMatchObject({ systeme: false, poste: true });
    expect(liste.filter((r) => r.nom === "Commercial(e)")).toHaveLength(0);
    expect(liste.some((r) => r.cle === "proprietaire")).toBe(false);
  });

  it("ne pose qu'une fois : un rôle supprimé ne revient pas", async () => {
    expect(await poserRolesDesPostes(db)).toBe(0);

    const { roleId } = await roleDe("Ménagère");
    await db.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId!));
    await db.delete(roles).where(eq(roles.id, roleId!));
    expect(await roleDe("Ménagère")).toMatchObject({ roleId: null });

    expect(await poserRolesDesPostes(db)).toBe(0);
    expect(await roleDe("Ménagère")).toMatchObject({ roleId: null });
  });

  it("pose le rôle d'un poste ajouté à la liste, dans la même opération", async () => {
    await ajouterPostePour(organizationId, userId, "Électricien");
    const electricien = await roleDe("Électricien");
    expect(electricien).toMatchObject({ cle: "electricien", nom: "Électricien", systeme: false });
    expect(await droitsDuRole(electricien.roleId!)).toContain("actifs.intervention.saisir");
  });

  it("rattache un poste au rôle que l'entreprise avait déjà composé, sans toucher à ses droits", async () => {
    const roleId = newId();
    await db.insert(roles).values({ id: roleId, organizationId, key: "topographe", name: "Topographe maison" });
    await db.insert(rolePermissions).values({ roleId, permissionKey: "projet.consulter" });

    await ajouterPostePour(organizationId, userId, "Topographe");
    expect(await roleDe("Topographe")).toMatchObject({ roleId, nom: "Topographe maison" });
    expect(await droitsDuRole(roleId)).toEqual(["projet.consulter"]);
  });

  it("renomme le rôle avec le poste, sauf si l'entreprise lui a donné un autre nom", async () => {
    const [{ id: electricienId }] = await db.select({ id: postes.id }).from(postes).where(eq(postes.libelle, "Électricien"));
    await renommerPostePour(organizationId, userId, electricienId, "Électricien bâtiment");
    expect(await roleDe("Électricien bâtiment")).toMatchObject({ nom: "Électricien bâtiment", cle: "electricien" });

    const [{ id: topographeId }] = await db.select({ id: postes.id }).from(postes).where(eq(postes.libelle, "Topographe"));
    await renommerPostePour(organizationId, userId, topographeId, "Topographe principal");
    expect(await roleDe("Topographe principal")).toMatchObject({ nom: "Topographe maison" });

    const [{ id: commercialId }] = await db.select({ id: postes.id }).from(postes).where(eq(postes.libelle, "Commercial(e)"));
    await renommerPostePour(organizationId, userId, commercialId, "Commercial terrain");
    expect(await roleDe("Commercial terrain")).toMatchObject({ cle: "commercial", nom: "Commercial" });
  });

  it("ne pose rien pour un poste retiré, et le pose quand il revient", async () => {
    const id = newId();
    await db.insert(postes).values({ id, organizationId, libelle: "Plombier", actif: false });
    expect(await poserRolesDesPostes(db, organizationId)).toBe(0);
    expect(await roleDe("Plombier")).toMatchObject({ roleId: null, propose: null });

    await basculerPostePour(organizationId, userId, id, true);
    expect(await roleDe("Plombier")).toMatchObject({ cle: "plombier", nom: "Plombier" });
  });
});
