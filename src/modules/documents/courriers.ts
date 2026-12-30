import "server-only";

import { and, desc, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs, organizations, users } from "@/db/schema";
import { newId } from "@/lib/ids";
import { prochainNumero, type Transaction } from "@/lib/sequences";
import { employees } from "@/modules/personnes/schema";
import { jourLocal } from "@/modules/presences/calcul";

import { bornerTaille, estPoliceCourrier, POLICE_PAR_DEFAUT, TAILLE_PAR_DEFAUT, type PoliceCourrier } from "./courriers-calcul";
import { courriers, type Courrier } from "./schema";
import { villeEntreprise } from "@/lib/reglages";

/** Ce que la personne saisit. Le numéro, lui, ne se saisit jamais. */
export interface SaisieCourrier {
  lieu: string;
  /** `AAAA-MM-JJ`. */
  dateCourrier: string;
  destinataire: string | null;
  objet: string;
  corps: string;
  signataire: string;
  fonction: string | null;
  /** Absente : la police de la charte à la création, inchangée à la correction. */
  police?: PoliceCourrier;
  /** Taille du corps en centièmes de point. Même règle que la police. */
  taillePolice?: number;
  /** Absent : inchangé à la correction, non confidentiel à la création. */
  confidentiel?: boolean;
}

/** Ce qui se fixe à la création et ne se corrige pas ensuite. */
export interface OrigineCourrier {
  /** Le fichier importé, déjà déposé. */
  original?: { chemin: string; nom: string; type: string } | null;
  /** Le courrier auquel celui-ci répond. */
  enReponseA?: string | null;
}

function nettoyer(saisie: SaisieCourrier) {
  return {
    ...(saisie.police !== undefined && { police: saisie.police }),
    ...(saisie.taillePolice !== undefined && { taillePolice: bornerTaille(saisie.taillePolice) }),
    ...(saisie.confidentiel !== undefined && { confidentiel: saisie.confidentiel }),
    lieu: saisie.lieu.trim(),
    dateCourrier: saisie.dateCourrier,
    destinataire: saisie.destinataire?.trim() || null,
    objet: saisie.objet.trim(),
    corps: saisie.corps.trim(),
    signataire: saisie.signataire.trim(),
    fonction: saisie.fonction?.trim() || null,
  };
}

/** Jour en cours dans le fuseau de l'entreprise : c'est lui qui fixe l'exercice du numéro. */
async function jourDeLEntreprise(executant: Transaction | typeof db, organizationId: string): Promise<string> {
  const [o] = await executant
    .select({ fuseau: organizations.timezone })
    .from(organizations)
    .where(eq(organizations.id, organizationId));
  return jourLocal(new Date(), o?.fuseau);
}

/**
 * Enregistre un courrier et lui attribue son numéro, dans la même transaction.
 *
 * Le compteur est annuel (COUR-2026-00001, puis COUR-2027-00001), sur l'année
 * de la SAISIE dans le fuseau de l'entreprise et non sur la date portée par
 * la lettre : un courrier antidaté ne doit pas reprendre un numéro d'une
 * année close.
 */
export async function creerCourrierDans(
  tx: Transaction,
  organizationId: string,
  saisie: SaisieCourrier,
  userId?: string,
  origine: OrigineCourrier = {},
): Promise<{ id: string; numero: string }> {
  const valeurs = nettoyer(saisie);
  const exercice = (await jourDeLEntreprise(tx, organizationId)).slice(0, 4);
  const numero = await prochainNumero(tx, organizationId, {
    cle: "courrier",
    prefix: `COUR-${exercice}-`,
    padding: 5,
    periode: exercice,
  });

  const id = newId();
  await tx.insert(courriers).values({
    id,
    organizationId,
    numero,
    ...valeurs,
    redigeParUserId: userId ?? null,
    originalChemin: origine.original?.chemin ?? null,
    originalNom: origine.original?.nom ?? null,
    originalType: origine.original?.type ?? null,
    enReponseA: origine.enReponseA ?? null,
  });

  if (userId) {
    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId,
      userId,
      action: "courrier.rediger",
      entityType: "courrier",
      entityId: id,
      after: { numero, objet: valeurs.objet, date: valeurs.dateCourrier, ...(origine.original && { importe: origine.original.nom }) },
    });
  }

  return { id, numero };
}

/**
 * Corrige un courrier. Le numéro ne bouge pas : c'est la même lettre.
 *
 * La trace garde l'avant et l'après de ce qui a changé — une lettre officielle
 * corrigée après envoi doit pouvoir se reconstituer telle qu'elle est partie.
 */
export async function modifierCourrierDans(
  tx: Transaction,
  organizationId: string,
  courrierId: string,
  saisie: SaisieCourrier,
  userId?: string,
): Promise<{ numero: string } | null> {
  const [avant] = await tx
    .select()
    .from(courriers)
    .where(
      and(
        eq(courriers.id, courrierId),
        eq(courriers.organizationId, organizationId),
        isNull(courriers.deletedAt),
      ),
    )
    .for("update");
  if (!avant) return null;

  const valeurs = nettoyer(saisie);
  await tx
    .update(courriers)
    .set({ ...valeurs, updatedAt: new Date(), version: sql`${courriers.version} + 1` })
    .where(and(eq(courriers.id, courrierId), eq(courriers.organizationId, organizationId)));

  const champs = Object.keys(valeurs) as (keyof typeof valeurs)[];
  const modifies = champs.filter((champ) => avant[champ] !== valeurs[champ]);

  if (userId && modifies.length > 0) {
    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId,
      userId,
      action: "courrier.modifier",
      entityType: "courrier",
      entityId: courrierId,
      before: Object.fromEntries(modifies.map((champ) => [champ, avant[champ]])),
      after: Object.fromEntries(modifies.map((champ) => [champ, valeurs[champ]])),
    });
  }

  return { numero: avant.numero };
}

/**
 * Retire un courrier. Suppression LOGIQUE : la ligne garde son numéro, si
 * bien que la suite reste sans trou et qu'aucun autre courrier ne le reprend.
 */
export async function supprimerCourrierDans(
  tx: Transaction,
  organizationId: string,
  courrierId: string,
  userId?: string,
): Promise<boolean> {
  const [retire] = await tx
    .update(courriers)
    .set({ deletedAt: new Date(), updatedAt: new Date(), version: sql`${courriers.version} + 1` })
    .where(
      and(
        eq(courriers.id, courrierId),
        eq(courriers.organizationId, organizationId),
        isNull(courriers.deletedAt),
      ),
    )
    .returning({ numero: courriers.numero, objet: courriers.objet });
  if (!retire) return false;

  if (userId) {
    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId,
      userId,
      action: "courrier.supprimer",
      entityType: "courrier",
      entityId: courrierId,
      before: retire,
    });
  }
  return true;
}

// ------------------------------------------------------------------ lecture

export async function courrierDe(organizationId: string, courrierId: string): Promise<Courrier | null> {
  const [ligne] = await db
    .select()
    .from(courriers)
    .where(
      and(
        eq(courriers.id, courrierId),
        eq(courriers.organizationId, organizationId),
        isNull(courriers.deletedAt),
      ),
    );
  return ligne ?? null;
}

/**
 * Valeurs proposées pour un nouveau courrier : la ville de l'entreprise, le
 * jour, puis les réglages du dernier courrier de CETTE personne. À son
 * premier, elle signe elle-même, sous le poste de sa fiche au Personnel.
 */
export async function brouillonCourrier(organizationId: string, userId: string): Promise<SaisieCourrier> {
  const [[o], [dernier], [moi]] = await Promise.all([
    db
      .select({ ville: organizations.city, fuseau: organizations.timezone })
      .from(organizations)
      .where(eq(organizations.id, organizationId)),
    db
      .select({
        signataire: courriers.signataire,
        fonction: courriers.fonction,
        lieu: courriers.lieu,
        police: courriers.police,
        taillePolice: courriers.taillePolice,
      })
      .from(courriers)
      .where(and(eq(courriers.organizationId, organizationId), eq(courriers.redigeParUserId, userId), isNull(courriers.deletedAt)))
      .orderBy(desc(courriers.createdAt))
      .limit(1),
    db
      .select({ compte: users.fullName, nom: employees.nom, poste: employees.poste })
      .from(users)
      .leftJoin(employees, and(eq(employees.userId, users.id), eq(employees.organizationId, organizationId), eq(employees.actif, true), isNull(employees.deletedAt)))
      .where(eq(users.id, userId))
      .limit(1),
  ]);
  return {
    lieu: dernier?.lieu ?? o?.ville ?? villeEntreprise(),
    dateCourrier: jourLocal(new Date(), o?.fuseau),
    destinataire: null,
    objet: "",
    corps: "",
    signataire: dernier?.signataire ?? moi?.nom ?? moi?.compte ?? "",
    fonction: dernier ? dernier.fonction : (moi?.poste ?? null),
    police: estPoliceCourrier(dernier?.police) ? dernier.police : POLICE_PAR_DEFAUT,
    taillePolice: dernier?.taillePolice ?? TAILLE_PAR_DEFAUT,
    confidentiel: false,
  };
}
