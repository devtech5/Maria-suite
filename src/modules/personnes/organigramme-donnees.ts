import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";

import { db } from "@/db";

import { employees } from "./schema";

/** Collaborateurs en poste, avec ce que montre l'organigramme : rien de personnel hors la photo. */
export async function personnesOrganigramme(organizationId: string) {
  return db
    .select({
      id: employees.id,
      nom: employees.nom,
      poste: employees.poste,
      service: employees.service,
      superieurId: employees.superieurId,
      photo: employees.photo,
    })
    .from(employees)
    .where(and(eq(employees.organizationId, organizationId), eq(employees.actif, true), isNull(employees.deletedAt)))
    .orderBy(asc(employees.nom));
}
