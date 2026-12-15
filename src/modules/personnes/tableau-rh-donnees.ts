import "server-only";

import { and, count, eq, gte, isNull, lte } from "drizzle-orm";

import { db } from "@/db";
import { conges } from "@/modules/presences/schema";

import { contratsTravail } from "./schema";

/** Ce que le tableau de bord RH lit hors des fiches : congés du jour, demandes en attente, contrats à signer. */
export async function chiffresRhDuJour(organizationId: string, aujourdhui: string) {
  const [[absents], [enAttente], [aSigner]] = await Promise.all([
    db
      .select({ n: count() })
      .from(conges)
      .where(and(eq(conges.organizationId, organizationId), isNull(conges.deletedAt), eq(conges.statut, "approuve"), lte(conges.debut, aujourdhui), gte(conges.fin, aujourdhui))),
    db
      .select({ n: count() })
      .from(conges)
      .where(and(eq(conges.organizationId, organizationId), isNull(conges.deletedAt), eq(conges.statut, "demande"))),
    db
      .select({ n: count() })
      .from(contratsTravail)
      .where(and(eq(contratsTravail.organizationId, organizationId), isNull(contratsTravail.deletedAt), isNull(contratsTravail.annuleLe), isNull(contratsTravail.signeLe))),
  ]);
  return { enConge: absents?.n ?? 0, congesEnAttente: enAttente?.n ?? 0, contratsASigner: aSigner?.n ?? 0 };
}
