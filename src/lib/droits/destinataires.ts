import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { accesAudit, accesBilan, accesModules, memberships, organizationModules, rolePermissions, roles } from "@/db/schema";

import { appliquerRestrictions, type NiveauAcces } from "./acces";
import { appliquerDecisions, avecDroitsDeTous, resoudreDroits, type Droit } from "./catalogue";

/**
 * Comptes de l'entreprise qui détiennent un droit — pour savoir qui prévenir
 * quand une dépense attend une approbation.
 *
 * Même résolution que la garde des droits (`garde.ts`), appliquée à tous les
 * membres d'un coup : plafond du rôle, puis modules coupés et niveaux d'accès.
 * L'abonnement en lecture seule n'entre pas en compte : on prévient quand
 * même, l'approbation attendra le renouvellement.
 */
export async function utilisateursAyantDroit(organizationId: string, droit: Droit): Promise<string[]> {
  const membres = await db
    .select({
      membershipId: memberships.id,
      userId: memberships.userId,
      estProprietaire: memberships.isOwner,
      roleId: memberships.roleId,
      roleCle: roles.key,
    })
    .from(memberships)
    .innerJoin(roles, eq(roles.id, memberships.roleId))
    .where(and(eq(memberships.organizationId, organizationId), eq(memberships.status, "actif")));
  if (membres.length === 0) return [];

  const [accords, coupes, niveaux, bilan, audit] = await Promise.all([
    db
      .select({ roleId: rolePermissions.roleId, cle: rolePermissions.permissionKey })
      .from(rolePermissions)
      .where(inArray(rolePermissions.roleId, [...new Set(membres.map((m) => m.roleId))])),
    db
      .select({ cle: organizationModules.moduleKey })
      .from(organizationModules)
      .where(and(eq(organizationModules.organizationId, organizationId), eq(organizationModules.enabled, false))),
    db
      .select({ membershipId: accesModules.membershipId, cle: accesModules.moduleKey, niveau: accesModules.niveau })
      .from(accesModules)
      .where(inArray(accesModules.membershipId, membres.map((m) => m.membershipId))),
    db.select({ userId: accesBilan.userId, ouvert: accesBilan.ouvert }).from(accesBilan).where(eq(accesBilan.organizationId, organizationId)),
    db.select({ userId: accesAudit.userId, ouvert: accesAudit.ouvert }).from(accesAudit).where(eq(accesAudit.organizationId, organizationId)),
  ]);
  const modulesCoupes = new Set(coupes.map((c) => c.cle));

  return membres
    .filter((m) => {
      const duRole = resoudreDroits({
        cleRole: m.roleCle,
        estProprietaire: m.estProprietaire,
        accords: accords.filter((a) => a.roleId === m.roleId).map((a) => a.cle),
      });
      const effectifs = appliquerRestrictions(avecDroitsDeTous(duRole), {
        modulesCoupes,
        niveaux: new Map(niveaux.filter((n) => n.membershipId === m.membershipId).map((n) => [n.cle, n.niveau as NiveauAcces])),
        estProprietaire: m.estProprietaire,
      });
      const decision = (liste: typeof bilan) => liste.find((d) => d.userId === m.userId)?.ouvert;
      return appliquerDecisions(effectifs, { bilan: decision(bilan), audit: decision(audit) }, modulesCoupes).has(droit);
    })
    .map((m) => m.userId);
}
