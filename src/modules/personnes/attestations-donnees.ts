import "server-only";

import { and, asc, desc, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs, organizations } from "@/db/schema";
import { newId } from "@/lib/ids";
import { prochainNumero } from "@/lib/sequences";
import { jourLocal } from "@/modules/presences/calcul";

import { refusAttestation } from "./attestations";
import { attestationsTravail, employees } from "./schema";

/** Collaborateurs à qui une attestation peut se délivrer : en poste, non supprimés. */
export async function collaborateursAttestables(organizationId: string) {
  return db
    .select({ id: employees.id, nom: employees.nom, matricule: employees.matricule, poste: employees.poste })
    .from(employees)
    .where(and(eq(employees.organizationId, organizationId), eq(employees.actif, true), isNull(employees.deletedAt)))
    .orderBy(asc(employees.nom));
}

export async function listerAttestations(organizationId: string) {
  return db
    .select()
    .from(attestationsTravail)
    .where(and(eq(attestationsTravail.organizationId, organizationId), isNull(attestationsTravail.deletedAt)))
    .orderBy(desc(attestationsTravail.createdAt))
    .limit(500);
}

export async function attestationAImprimer(organizationId: string, id: string) {
  const [a] = await db
    .select()
    .from(attestationsTravail)
    .where(and(eq(attestationsTravail.id, id), eq(attestationsTravail.organizationId, organizationId), isNull(attestationsTravail.deletedAt)));
  return a ?? null;
}

export type AttestationTravail = typeof attestationsTravail.$inferSelect;

/**
 * Délivre une attestation : fige ce que la fiche dit ce jour-là et attribue
 * le numéro dans la même transaction (`ATT-AAAA-NNNNN`).
 */
export async function delivrerAttestationPour(
  organizationId: string,
  userId: string,
  saisie: { employeeId: string; signataireNom: string; signataireQualite: string },
): Promise<{ id: string; numero: string }> {
  return db.transaction(async (tx) => {
    const [org] = await tx.select({ fuseau: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId));
    const aujourdhui = jourLocal(new Date(), org?.fuseau ?? undefined);
    const [e] = await tx
      .select()
      .from(employees)
      .where(and(eq(employees.id, saisie.employeeId), eq(employees.organizationId, organizationId), isNull(employees.deletedAt)));
    if (!e) throw new Error("Collaborateur inconnu.");
    const signataireNom = saisie.signataireNom.trim();
    const signataireQualite = saisie.signataireQualite.trim();
    const refus = refusAttestation({ actif: e.actif, debut: e.debut, aujourdhui, signataireNom, signataireQualite });
    if (refus) throw new Error(refus);

    const annee = aujourdhui.slice(0, 4);
    const numero = await prochainNumero(tx, organizationId, { cle: "attestation_travail", prefix: `ATT-${annee}-`, padding: 5, periode: annee });
    const id = newId();
    const ligne = {
      id,
      organizationId,
      employeeId: e.id,
      numero,
      civilite: e.civilite,
      sexe: e.sexe,
      nom: e.nom,
      matricule: e.matricule,
      poste: e.poste,
      contrat: e.contrat,
      debut: e.debut,
      fin: e.fin,
      signataireNom,
      signataireQualite,
      delivreeLe: aujourdhui,
      delivreeParUserId: userId,
    };
    await tx.insert(attestationsTravail).values(ligne);
    await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action: "personnes.attestation.delivrer", entityType: "attestation_travail", entityId: id, after: ligne });
    return { id, numero };
  });
}

/** Annule une attestation délivrée : le numéro reste, la feuille porte la mention. */
export async function annulerAttestationPour(organizationId: string, userId: string, id: string, motif: string): Promise<void> {
  const raison = motif.trim();
  if (!raison) throw new Error("Indiquez le motif de l'annulation.");
  await db.transaction(async (tx) => {
    const [a] = await tx
      .select()
      .from(attestationsTravail)
      .where(and(eq(attestationsTravail.id, id), eq(attestationsTravail.organizationId, organizationId), isNull(attestationsTravail.deletedAt)))
      .for("update");
    if (!a) throw new Error("Attestation introuvable.");
    if (a.annuleLe) throw new Error("Cette attestation est déjà annulée.");
    const maintenant = new Date();
    await tx
      .update(attestationsTravail)
      .set({ annuleLe: maintenant, motifAnnulation: raison, updatedAt: maintenant, version: a.version + 1 })
      .where(and(eq(attestationsTravail.id, id), eq(attestationsTravail.organizationId, organizationId)));
    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId,
      userId,
      action: "personnes.attestation.annuler",
      entityType: "attestation_travail",
      entityId: id,
      before: { annuleLe: null },
      after: { annuleLe: maintenant.toISOString(), motifAnnulation: raison },
    });
  });
}
