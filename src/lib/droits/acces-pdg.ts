import "server-only";

import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { accesAudit, accesBilan, memberships, roles, users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { newId } from "@/lib/ids";

import { ACCES_DECIDES, estRolePdg, resoudreDroits, type ModuleDecide } from "./catalogue";

/**
 * Les modules que la PDG ouvre ou ferme compte par compte : le bilan général
 * et l'audit interne. Sans décision, le rôle décide.
 */

// Les deux tables ont les mêmes colonnes ; Drizzle ne sait pas interroger leur union.
const TABLES = { bilan: accesBilan, audit: accesAudit as unknown as typeof accesBilan } as const satisfies Record<ModuleDecide, unknown>;

async function pdgEnPlace(org: string): Promise<boolean> {
  const cles = await db
    .select({ cle: roles.key })
    .from(memberships)
    .innerJoin(roles, eq(roles.id, memberships.roleId))
    .where(and(eq(memberships.organizationId, org), eq(memberships.status, "actif"), isNull(memberships.deletedAt)));
  return cles.some((c) => estRolePdg(c.cle));
}

/** La PDG tient ces accès. Tant qu'elle n'a pas de compte, le propriétaire les règle. */
export const tientLesAcces = async (session: { organizationId: string; roleCle: string | null; estProprietaire: boolean }): Promise<boolean> =>
  estRolePdg(session.roleCle) || (session.estProprietaire && !(await pdgEnPlace(session.organizationId)));

export interface CompteDecide {
  userId: string;
  nom: string;
  role: string;
  ouvert: boolean;
  /** La PDG a tranché pour ce compte ; sinon son rôle décide. */
  decide: boolean;
  /** Le compte de la PDG ne se ferme pas : personne ne pourrait le rouvrir. */
  verrouille: boolean;
}

/** Tous les comptes actifs, et ce que chacun voit du module. */
export async function comptesDecides(org: string, module: ModuleDecide): Promise<CompteDecide[]> {
  const table = TABLES[module];
  const droit = ACCES_DECIDES[module];
  const lignes = await db
    .select({
      userId: users.id,
      nom: users.fullName,
      role: roles.name,
      cle: roles.key,
      proprietaire: memberships.isOwner,
      accorde: sql<boolean>`exists (select 1 from role_permissions rp where rp.role_id = ${roles.id} and rp.permission_key = ${droit})`,
      decision: table.ouvert,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .innerJoin(roles, eq(roles.id, memberships.roleId))
    .leftJoin(table, and(eq(table.userId, users.id), eq(table.organizationId, org)))
    .where(and(eq(memberships.organizationId, org), eq(memberships.status, "actif"), isNull(memberships.deletedAt)))
    .orderBy(asc(users.fullName));
  return lignes.map((l) => {
    const duRole = resoudreDroits({ cleRole: l.cle, estProprietaire: l.proprietaire, accords: l.accorde ? [droit] : [] }).has(droit);
    return { userId: l.userId, nom: l.nom, role: l.role, ouvert: l.decision ?? duRole, decide: l.decision !== null, verrouille: estRolePdg(l.cle) };
  });
}

/** Ouvre ou ferme le module à un compte. L'appelant a vérifié que l'auteur tient l'accès. */
export async function deciderAccesModule(org: string, auteurId: string, module: ModuleDecide, userId: string, ouvert: boolean): Promise<string> {
  const compte = (await comptesDecides(org, module)).find((c) => c.userId === userId);
  if (!compte) throw new Error("Ce compte n'est pas actif dans l'entreprise.");
  if (compte.verrouille || userId === auteurId) throw new Error("Cet accès ne se retire pas : personne ne pourrait le rendre.");
  const table = TABLES[module];
  const champs = { ouvert, decideParUserId: auteurId };
  await db
    .insert(table)
    .values({ id: newId(), organizationId: org, userId, ...champs })
    .onConflictDoUpdate({ target: [table.organizationId, table.userId], set: { ...champs, updatedAt: new Date() } });
  await tracerPour(org, auteurId, { action: `${module}.acces`, entite: "user", entiteId: userId, avant: { ouvert: compte.ouvert }, apres: { ouvert } });
  return compte.nom;
}
