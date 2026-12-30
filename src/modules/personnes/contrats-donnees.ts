import "server-only";

import { and, asc, desc, eq, isNull } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs, organizations } from "@/db/schema";
import { CATEGORIES_SOCIOPROFESSIONNELLES, estCategorie } from "@/lib/comptabilite/categories-socioprofessionnelles";
import { identiteEntreprise } from "@/lib/identite";
import { newId } from "@/lib/ids";
import { siegeSocial } from "@/lib/pied-document";
import { prochainNumero } from "@/lib/sequences";
import { jourLocal } from "@/modules/presences/calcul";

import { articlesContrat, essaiParDefaut, modelePourContrat, refusContrat, type DonneesContrat, type ModeleContrat } from "./contrats";
import { contratsTravail, employees, postes } from "./schema";

/** Collaborateurs en poste, avec ce qu'il faut pour pré-remplir le formulaire. */
export async function collaborateursContractables(organizationId: string) {
  const lignes = await db
    .select({
      id: employees.id,
      nom: employees.nom,
      matricule: employees.matricule,
      poste: employees.poste,
      contrat: employees.contrat,
      debut: employees.debut,
      fin: employees.fin,
      finPeriodeEssai: employees.finPeriodeEssai,
      salaireBase: employees.salaireBase,
      categorie: postes.categorie,
    })
    .from(employees)
    .leftJoin(postes, and(eq(postes.organizationId, employees.organizationId), eq(postes.libelle, employees.poste), isNull(postes.deletedAt)))
    .where(and(eq(employees.organizationId, organizationId), eq(employees.actif, true), isNull(employees.deletedAt)))
    .orderBy(asc(employees.nom));
  // Un même libellé de poste ne se répète pas, mais la jointure se garde d'un doublon.
  const vus = new Set<string>();
  return lignes
    .filter((l) => (vus.has(l.id) ? false : (vus.add(l.id), true)))
    .map((l) => ({
      ...l,
      modele: modelePourContrat(l.contrat),
      essaiMois: essaiParDefaut(estCategorie(l.categorie) ? l.categorie : null),
    }));
}

export type CollaborateurContractable = Awaited<ReturnType<typeof collaborateursContractables>>[number];

export async function listerContrats(organizationId: string) {
  return db
    .select({
      id: contratsTravail.id,
      employeeId: contratsTravail.employeeId,
      numero: contratsTravail.numero,
      modele: contratsTravail.modele,
      nom: contratsTravail.nom,
      matricule: contratsTravail.matricule,
      poste: contratsTravail.poste,
      debut: contratsTravail.debut,
      fin: contratsTravail.fin,
      genereLe: contratsTravail.genereLe,
      signeLe: contratsTravail.signeLe,
      annuleLe: contratsTravail.annuleLe,
    })
    .from(contratsTravail)
    .where(and(eq(contratsTravail.organizationId, organizationId), isNull(contratsTravail.deletedAt)))
    .orderBy(desc(contratsTravail.createdAt))
    .limit(500);
}

export async function contratAImprimer(organizationId: string, id: string) {
  const [c] = await db
    .select()
    .from(contratsTravail)
    .where(and(eq(contratsTravail.id, id), eq(contratsTravail.organizationId, organizationId), isNull(contratsTravail.deletedAt)));
  return c ?? null;
}

export type ContratTravail = typeof contratsTravail.$inferSelect;

export interface SaisieContrat {
  employeeId: string;
  modele: ModeleContrat;
  debut: string;
  fin: string | null;
  motifCdd: string | null;
  essaiMois: number;
  dureeHebdo: number;
  lieuTravail: string;
  avantages: string | null;
  clausesParticulieres: string | null;
  signataireNom: string;
  signataireQualite: string;
}

/**
 * Génère un contrat : fige la fiche du collaborateur, l'identité de
 * l'entreprise et le texte des articles, et attribue le numéro dans la même
 * transaction (`CTR-AAAA-NNNNN`).
 */
export async function genererContratPour(organizationId: string, userId: string, saisie: SaisieContrat): Promise<{ id: string; numero: string }> {
  const identite = await identiteEntreprise(organizationId);
  return db.transaction(async (tx) => {
    const [org] = await tx.select({ fuseau: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId));
    const aujourdhui = jourLocal(new Date(), org?.fuseau ?? undefined);
    const [e] = await tx
      .select()
      .from(employees)
      .where(and(eq(employees.id, saisie.employeeId), eq(employees.organizationId, organizationId), isNull(employees.deletedAt)));
    if (!e) throw new Error("Collaborateur inconnu.");
    const [poste] = await tx
      .select({ categorie: postes.categorie })
      .from(postes)
      .where(and(eq(postes.organizationId, organizationId), eq(postes.libelle, e.poste), isNull(postes.deletedAt)))
      .limit(1);
    const categorie = CATEGORIES_SOCIOPROFESSIONNELLES.find((c) => c.cle === poste?.categorie)?.libelle ?? null;

    const fin = saisie.modele === "cdi" ? null : saisie.fin;
    const refus = refusContrat({ actif: e.actif, ...saisie, fin, salaireBase: e.salaireBase });
    if (refus) throw new Error(refus);

    const donnees: DonneesContrat = {
      modele: saisie.modele,
      entreprise: identite.nom,
      formeJuridique: identite.formeJuridique,
      capitalSocial: identite.capitalSocial,
      devise: identite.devise,
      siege: siegeSocial({ mentions: identite.piedDePage, adresse: identite.adresse, ville: identite.ville }),
      rccm: identite.rccm,
      identifiantFiscal: identite.identifiantFiscal,
      numeroEmployeurSocial: identite.numeroEmployeurSocial,
      signataireNom: saisie.signataireNom.trim(),
      signataireQualite: saisie.signataireQualite.trim(),
      civilite: e.civilite,
      sexe: e.sexe,
      nom: e.nom,
      matricule: e.matricule,
      dateNaissance: e.dateNaissance,
      lieuNaissance: e.lieuNaissance,
      nationalite: e.nationalite,
      adresse: e.adresse,
      numeroCnps: e.numeroCnps,
      poste: e.poste,
      categorie: saisie.modele === "stage" ? null : categorie,
      service: e.service,
      lieuTravail: saisie.lieuTravail.trim(),
      debut: saisie.debut,
      fin,
      motifCdd: saisie.modele === "cdd" ? saisie.motifCdd?.trim() || null : null,
      essaiMois: saisie.modele === "stage" ? 0 : saisie.essaiMois,
      dureeHebdo: saisie.dureeHebdo,
      salaireBase: e.salaireBase,
      netConvenu: e.netConvenu,
      avantages: saisie.avantages?.trim() || null,
      clausesParticulieres: saisie.clausesParticulieres?.trim() || null,
    };
    const articles = articlesContrat(donnees);

    const annee = aujourdhui.slice(0, 4);
    const numero = await prochainNumero(tx, organizationId, { cle: "contrat_travail", prefix: `CTR-${annee}-`, padding: 5, periode: annee });
    const id = newId();
    const ligne = {
      id,
      organizationId,
      employeeId: e.id,
      numero,
      modele: saisie.modele,
      nom: e.nom,
      matricule: e.matricule,
      poste: e.poste,
      debut: saisie.debut,
      fin,
      donnees,
      articles,
      genereLe: aujourdhui,
      genereParUserId: userId,
    };
    await tx.insert(contratsTravail).values(ligne);
    await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action: "personnes.contrat.generer", entityType: "contrat_travail", entityId: id, after: { numero, modele: saisie.modele, employeeId: e.id } });
    return { id, numero };
  });
}

/** Note le jour où le contrat a été signé par les deux parties. */
export async function marquerContratSignePour(organizationId: string, userId: string, id: string, signeLe: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [c] = await tx
      .select()
      .from(contratsTravail)
      .where(and(eq(contratsTravail.id, id), eq(contratsTravail.organizationId, organizationId), isNull(contratsTravail.deletedAt)))
      .for("update");
    if (!c) throw new Error("Contrat introuvable.");
    if (c.annuleLe) throw new Error("Ce contrat est annulé.");
    if (signeLe < c.genereLe) throw new Error("La signature ne peut précéder la génération du contrat.");
    await tx
      .update(contratsTravail)
      .set({ signeLe, updatedAt: new Date(), version: c.version + 1 })
      .where(and(eq(contratsTravail.id, id), eq(contratsTravail.organizationId, organizationId)));
    await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action: "personnes.contrat.signer", entityType: "contrat_travail", entityId: id, before: { signeLe: c.signeLe }, after: { signeLe } });
  });
}

/** Annule un contrat : le numéro reste, la feuille porte la mention. */
export async function annulerContratPour(organizationId: string, userId: string, id: string, motif: string): Promise<void> {
  const raison = motif.trim();
  if (!raison) throw new Error("Indiquez le motif de l'annulation.");
  await db.transaction(async (tx) => {
    const [c] = await tx
      .select()
      .from(contratsTravail)
      .where(and(eq(contratsTravail.id, id), eq(contratsTravail.organizationId, organizationId), isNull(contratsTravail.deletedAt)))
      .for("update");
    if (!c) throw new Error("Contrat introuvable.");
    if (c.annuleLe) throw new Error("Ce contrat est déjà annulé.");
    const maintenant = new Date();
    await tx
      .update(contratsTravail)
      .set({ annuleLe: maintenant, motifAnnulation: raison, updatedAt: maintenant, version: c.version + 1 })
      .where(and(eq(contratsTravail.id, id), eq(contratsTravail.organizationId, organizationId)));
    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId,
      userId,
      action: "personnes.contrat.annuler",
      entityType: "contrat_travail",
      entityId: id,
      before: { annuleLe: null },
      after: { annuleLe: maintenant.toISOString(), motifAnnulation: raison },
    });
  });
}
