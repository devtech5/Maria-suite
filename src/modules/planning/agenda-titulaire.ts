import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/db";
import { memberships, roles, users } from "@/db/schema";
import { categorieDuRole } from "@/lib/droits/rubriques";

import { reglagesAgenda } from "./schema";

export interface TitulaireAgenda {
  userId: string;
  nom: string;
}

/**
 * À qui est l'agenda de direction : la personne choisie dans ses réglages,
 * sinon le premier compte actif qui tient le rôle de PDG. Nul tant que ni
 * l'une ni l'autre n'existe.
 */
export const titulaireAgenda = cache(async (organizationId: string): Promise<TitulaireAgenda | null> => {
  const [membres, [reglage]] = await Promise.all([
    db
      .select({ userId: memberships.userId, nom: users.fullName, role: roles.key })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .innerJoin(roles, eq(roles.id, memberships.roleId))
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.status, "actif")))
      .orderBy(asc(memberships.createdAt)),
    db
      .select({ userId: reglagesAgenda.titulaireUserId })
      .from(reglagesAgenda)
      .where(and(eq(reglagesAgenda.organizationId, organizationId), isNull(reglagesAgenda.deletedAt))),
  ]);
  const choisi = membres.find((m) => m.userId === reglage?.userId) ?? membres.find((m) => categorieDuRole(m.role) === "pdg");
  return choisi ? { userId: choisi.userId, nom: choisi.nom } : null;
});
