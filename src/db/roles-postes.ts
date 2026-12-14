import { and, asc, eq, isNull, sql } from "drizzle-orm";

import type { db as Db } from "@/db";
import { permissions, rolePermissions, roles } from "@/db/schema/rbac";
import { presetRole } from "@/lib/droits/catalogue";
import { roleDuPoste } from "@/lib/droits/roles-postes";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";
import { postes } from "@/modules/personnes/schema";

type Base = typeof Db | Transaction;

/**
 * Pose le rôle de chaque poste qui n'en a pas encore reçu : un rôle composé
 * à son nom, ou le rôle fourni auquel il revient (`roleDuPoste`). Rend le
 * nombre de rôles créés.
 *
 * Appelée au démarrage (rattrapage, toutes entreprises) et quand un poste
 * entre dans la liste ou y revient (une seule entreprise).
 *
 * Une seule fois par poste (`role_propose_le`) : un rôle que l'entreprise
 * supprime ne revient pas au démarrage suivant, et un rôle existant — même
 * clé, composé par l'entreprise avant — se rattache sans être retouché.
 * Seul un rôle fourni absent (module coupé) laisse le poste en attente :
 * il s'y rattachera quand le module rouvrira.
 *
 * Un poste retiré de la liste n'en reçoit pas : il ne se choisit plus.
 */
export async function poserRolesDesPostes(base: Base, organizationId?: string): Promise<number> {
  const enAttente = await base
    .select({ id: postes.id, organizationId: postes.organizationId, libelle: postes.libelle })
    .from(postes)
    .where(
      and(
        isNull(postes.roleProposeLe),
        isNull(postes.deletedAt),
        eq(postes.actif, true),
        organizationId ? eq(postes.organizationId, organizationId) : undefined,
      ),
    )
    .orderBy(asc(postes.organizationId), asc(postes.ordre), asc(postes.libelle));
  if (enAttente.length === 0) return 0;

  // Un droit hors du miroir `permissions` violerait la clé étrangère : il
  // n'existe pas encore pour la base, il ne s'accorde pas.
  const connus = new Set((await base.select({ cle: permissions.key }).from(permissions)).map((p) => p.cle));

  let crees = 0;
  for (const poste of enAttente) {
    const voulu = roleDuPoste(poste.libelle, poste.id);
    await base.transaction(async (tx) => {
      const [existant] = await tx
        .select({ id: roles.id })
        .from(roles)
        .where(and(eq(roles.organizationId, poste.organizationId), eq(roles.key, voulu.cle), isNull(roles.deletedAt)));
      let roleId = existant?.id;

      if (!roleId) {
        if (voulu.genre === "fourni") return;
        roleId = newId();
        await tx.insert(roles).values({
          id: roleId,
          organizationId: poste.organizationId,
          key: voulu.cle,
          name: voulu.nom,
          description: voulu.description,
          isSystem: false,
        });
        const droits = voulu.droits.filter((d) => connus.has(d));
        if (droits.length > 0) {
          await tx.insert(rolePermissions).values(droits.map((permissionKey) => ({ roleId: roleId!, permissionKey })));
        }
        crees += 1;
      }

      const maintenant = new Date();
      await tx
        .update(postes)
        .set({ roleId, roleProposeLe: maintenant, updatedAt: maintenant, version: sql`${postes.version} + 1` })
        .where(eq(postes.id, poste.id));
    });
  }
  return crees;
}

/**
 * Le rôle d'un poste renommé le suit, tant qu'il porte encore l'ancien nom
 * et qu'il est composé : un nom choisi par l'entreprise, ou celui d'un rôle
 * fourni, ne se touche pas.
 */
export async function renommerRoleDuPosteDans(tx: Transaction, organizationId: string, posteId: string, ancien: string, nouveau: string): Promise<void> {
  const [lien] = await tx
    .select({ roleId: roles.id, cle: roles.key, nom: roles.name, systeme: roles.isSystem })
    .from(postes)
    .innerJoin(roles, eq(roles.id, postes.roleId))
    .where(and(eq(postes.organizationId, organizationId), eq(postes.id, posteId)));
  if (!lien || lien.systeme || presetRole(lien.cle) || lien.nom !== ancien) return;
  await tx
    .update(roles)
    .set({ name: nouveau, updatedAt: new Date() })
    .where(and(eq(roles.id, lien.roleId), eq(roles.organizationId, organizationId)));
}
