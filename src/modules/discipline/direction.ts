import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { memberships, roles } from "@/db/schema";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";

import { quiDecide } from "./regles";

/** Les comptes qui décident d'une sanction : voir `quiDecide`. */
export async function comptesQuiDecident(organizationId: string): Promise<string[]> {
  const ayantDroit = await utilisateursAyantDroit(organizationId, "discipline.prononcer");
  if (ayantDroit.length === 0) return [];
  const comptes = await db
    .select({ userId: memberships.userId, roleCle: roles.key, proprietaire: memberships.isOwner })
    .from(memberships)
    .innerJoin(roles, eq(roles.id, memberships.roleId))
    .where(and(eq(memberships.organizationId, organizationId), eq(memberships.status, "actif"), inArray(memberships.userId, ayantDroit)));
  return quiDecide(comptes);
}
