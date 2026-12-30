import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/db";
import { memberships, roles } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import type { Droit } from "@/lib/droits/catalogue";
import { fmt } from "@/lib/format";
import { symboleCourt } from "@/lib/reglages";
import type { Transaction } from "@/lib/sequences";

import { plafondsApprobation } from "./plafonds-schema";

/** Droits que le plafond encadre : dépenses de projet, bons de caisse et bons de commande internes. */
export const DROITS_PLAFONNES: readonly Droit[] = ["depense.approuver", "tresorerie.bon.approuver"];

export async function plafondsParRole(organizationId: string): Promise<Map<string, number>> {
  const lignes = await db
    .select({ roleId: plafondsApprobation.roleId, montant: plafondsApprobation.montant })
    .from(plafondsApprobation)
    .where(and(eq(plafondsApprobation.organizationId, organizationId), isNull(plafondsApprobation.deletedAt)));
  return new Map(lignes.map((l) => [l.roleId, l.montant]));
}

/**
 * Pourquoi cette personne ne peut pas approuver ce montant ; nul si elle le
 * peut. Le propriétaire fixe les plafonds : il n'en a pas.
 */
export async function refusPlafond(
  tx: Transaction | typeof db,
  organizationId: string,
  acteur: { userId: string; estProprietaire: boolean },
  montant: number,
): Promise<string | null> {
  if (acteur.estProprietaire) return null;
  const [ligne] = await tx
    .select({ plafond: plafondsApprobation.montant })
    .from(memberships)
    .innerJoin(plafondsApprobation, and(eq(plafondsApprobation.roleId, memberships.roleId), eq(plafondsApprobation.organizationId, memberships.organizationId), isNull(plafondsApprobation.deletedAt)))
    .where(and(eq(memberships.organizationId, organizationId), eq(memberships.userId, acteur.userId)));
  if (!ligne || montant <= ligne.plafond) return null;
  return `${fmt(montant)} ${symboleCourt()} dépassent votre pouvoir de dépense, fixé à ${fmt(ligne.plafond)} ${symboleCourt()}. Une personne au plafond plus élevé doit approuver.`;
}

/** Fixe les plafonds de plusieurs rôles ; `null` lève celui du rôle. */
export async function fixerPlafondsPour(organizationId: string, userId: string, plafonds: ReadonlyMap<string, number | null>): Promise<void> {
  if (plafonds.size === 0) return;
  for (const montant of plafonds.values()) {
    if (montant !== null && (!Number.isSafeInteger(montant) || montant < 0)) throw new Error("Un plafond s'écrit en chiffres.");
  }
  const connus = await db
    .select({ id: roles.id, nom: roles.name })
    .from(roles)
    .where(and(eq(roles.organizationId, organizationId), inArray(roles.id, [...plafonds.keys()])));
  if (connus.length !== plafonds.size) throw new Error("Rôle introuvable.");
  await db.transaction(async (tx) => {
    for (const [roleId, montant] of plafonds) {
      if (montant === null) {
        await tx.delete(plafondsApprobation).where(and(eq(plafondsApprobation.organizationId, organizationId), eq(plafondsApprobation.roleId, roleId)));
        continue;
      }
      await tx
        .insert(plafondsApprobation)
        .values({ organizationId, roleId, montant, modifieParUserId: userId })
        .onConflictDoUpdate({
          target: [plafondsApprobation.organizationId, plafondsApprobation.roleId],
          set: { montant, modifieParUserId: userId, updatedAt: new Date() },
        });
    }
  });
  await tracerPour(organizationId, userId, {
    action: "plafond.fixer",
    entite: "organisation",
    entiteId: organizationId,
    apres: Object.fromEntries(connus.map((r) => [r.nom, plafonds.get(r.id) ?? "sans plafond"])),
  });
}
