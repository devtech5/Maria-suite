import "server-only";

import { cache } from "react";
import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { exigerEntreprise } from "@/lib/auth/dal";
import { db } from "@/db";
import { accesBilan, memberships, roles, users } from "@/db/schema";
import { tracerPour } from "@/lib/audit";
import { estRolePdg, resoudreDroits } from "@/lib/droits/catalogue";
import { droitsActifs } from "@/lib/droits/garde";
import { newId } from "@/lib/ids";

async function pdgEnPlace(org: string): Promise<boolean> {
  const cles = await db
    .select({ cle: roles.key })
    .from(memberships)
    .innerJoin(roles, eq(roles.id, memberships.roleId))
    .where(and(eq(memberships.organizationId, org), eq(memberships.status, "actif"), isNull(memberships.deletedAt)));
  return cles.some((c) => estRolePdg(c.cle));
}

/** Qui lit le bilan général, et qui en saisit les chiffres de référence : la direction qui tient aussi les écritures, pas un associé. */
export const sessionBilan = cache(async () => {
  const [session, droits] = await Promise.all([exigerEntreprise(), droitsActifs()]);
  const consulter = droits.has("bilan.consulter");
  // La PDG tient l'accès. Tant qu'elle n'a pas de compte, le propriétaire le règle.
  const regler = consulter && (estRolePdg(session.roleCle) || (session.estProprietaire && !(await pdgEnPlace(session.organizationId))));
  return { session, droits, consulter, regler, saisir: consulter && droits.has("comptabilite.ecriture.enregistrer") };
});

export interface CompteBilan {
  userId: string;
  nom: string;
  role: string;
  ouvert: boolean;
  /** La PDG a tranché pour ce compte ; sinon son rôle décide. */
  decide: boolean;
  /** Le compte de la PDG ne se ferme pas : personne ne pourrait le rouvrir. */
  verrouille: boolean;
}

/** Tous les comptes actifs, et ce que chacun voit du bilan. */
export async function comptesBilan(org: string): Promise<CompteBilan[]> {
  const lignes = await db
    .select({
      userId: users.id,
      nom: users.fullName,
      role: roles.name,
      cle: roles.key,
      proprietaire: memberships.isOwner,
      accorde: sql<boolean>`exists (select 1 from role_permissions rp where rp.role_id = ${roles.id} and rp.permission_key = 'bilan.consulter')`,
      decision: accesBilan.ouvert,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .innerJoin(roles, eq(roles.id, memberships.roleId))
    .leftJoin(accesBilan, and(eq(accesBilan.userId, users.id), eq(accesBilan.organizationId, org)))
    .where(and(eq(memberships.organizationId, org), eq(memberships.status, "actif"), isNull(memberships.deletedAt)))
    .orderBy(asc(users.fullName));
  return lignes.map((l) => {
    const duRole = resoudreDroits({ cleRole: l.cle, estProprietaire: l.proprietaire, accords: l.accorde ? ["bilan.consulter"] : [] }).has("bilan.consulter");
    return { userId: l.userId, nom: l.nom, role: l.role, ouvert: l.decision ?? duRole, decide: l.decision !== null, verrouille: estRolePdg(l.cle) };
  });
}

/** Ouvre ou ferme le bilan à un compte. L'appelant a vérifié que l'auteur tient l'accès. */
export async function deciderAccesPour(org: string, auteurId: string, userId: string, ouvert: boolean): Promise<string> {
  const compte = (await comptesBilan(org)).find((c) => c.userId === userId);
  if (!compte) throw new Error("Ce compte n'est pas actif dans l'entreprise.");
  if (compte.verrouille || userId === auteurId) throw new Error("Cet accès ne se retire pas : personne ne pourrait le rendre.");
  const champs = { ouvert, decideParUserId: auteurId };
  await db
    .insert(accesBilan)
    .values({ id: newId(), organizationId: org, userId, ...champs })
    .onConflictDoUpdate({ target: [accesBilan.organizationId, accesBilan.userId], set: { ...champs, updatedAt: new Date() } });
  await tracerPour(org, auteurId, { action: "bilan.acces", entite: "user", entiteId: userId, avant: { ouvert: compte.ouvert }, apres: { ouvert } });
  return compte.nom;
}
