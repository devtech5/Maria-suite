import "server-only";

import { and, asc, desc, eq, isNull, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs, organizations } from "@/db/schema";
import { newId } from "@/lib/ids";
import { prochainNumero, type Transaction } from "@/lib/sequences";
import { jourLocal } from "@/modules/presences/calcul";

import { piecesCommerciales } from "@/modules/facturation/schema";
import { tiers } from "@/modules/tiers/schema";

import { projets } from "./schema";
import {
  conditionsDefaut,
  CUMUL_NUL,
  PREFIXE_SITUATION,
  decompter,
  lireCumul,
  refusConditions,
  type ConditionsSituation,
  type Decompte,
} from "./situations-regles";
import { conditionsSituations, situationsTravaux } from "./situations-schema";
import { fuseauEntreprise } from "@/lib/reglages";

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

async function journaliser(tx: Transaction, organizationId: string, userId: string, action: string, entityType: string, entityId: string, apres: Record<string, unknown>) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType, entityId, after: apres });
}

function versConditions(l: typeof conditionsSituations.$inferSelect): ConditionsSituation {
  return {
    montantMarcheHt: l.montantMarcheHt,
    tauxRetenueBp: l.tauxRetenueBp,
    avanceDemarrage: l.avanceDemarrage,
    remboursementDebutBp: l.remboursementDebutBp,
    remboursementFinBp: l.remboursementFinBp,
    tauxTvaBp: l.tauxTvaBp,
  };
}

const actives = (projetId: string, organizationId: string) =>
  and(
    eq(situationsTravaux.projetId, projetId),
    eq(situationsTravaux.organizationId, organizationId),
    isNull(situationsTravaux.annuleeLe),
    isNull(situationsTravaux.deletedAt),
  );

export interface EtatConditions {
  /** Les conditions enregistrées, ou null : le marché n'est pas encore paramétré. */
  conditions: ConditionsSituation | null;
  /** Ce que le formulaire propose : les conditions, sinon le prix de vente du projet et les valeurs de départ. */
  proposees: ConditionsSituation;
  /** Une situation est établie : les conditions ne bougent plus. */
  figees: boolean;
}

export async function conditionsDe(organizationId: string, projetId: string): Promise<EtatConditions> {
  const [[ligne], [projet], [{ n }]] = await Promise.all([
    db
      .select()
      .from(conditionsSituations)
      .where(and(eq(conditionsSituations.organizationId, organizationId), eq(conditionsSituations.projetId, projetId), isNull(conditionsSituations.deletedAt))),
    db.select({ prixVente: projets.prixVente }).from(projets).where(and(eq(projets.id, projetId), eq(projets.organizationId, organizationId))),
    db.select({ n: sql<number>`count(*)::int` }).from(situationsTravaux).where(actives(projetId, organizationId)),
  ]);
  const conditions = ligne ? versConditions(ligne) : null;
  return {
    conditions,
    proposees: conditions ?? { montantMarcheHt: projet?.prixVente ?? 0, ...conditionsDefaut() },
    figees: Number(n) > 0,
  };
}

/** Fixe les conditions du marché d'un projet, tant qu'aucune situation n'est établie. */
export async function enregistrerConditionsPour(organizationId: string, userId: string, projetId: string, c: ConditionsSituation): Promise<void> {
  const refus = refusConditions(c);
  if (refus) throw new Error(refus);
  await db.transaction(async (tx) => {
    const [projet] = await tx
      .select({ id: projets.id })
      .from(projets)
      .where(and(eq(projets.id, projetId), eq(projets.organizationId, organizationId), isNull(projets.deletedAt)))
      .for("update");
    if (!projet) throw new Error("Projet introuvable.");
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(situationsTravaux).where(actives(projetId, organizationId));
    if (Number(n) > 0) throw new Error("Une situation est déjà établie : les conditions du marché sont figées. Annulez les situations pour les changer.");
    const valeurs = { ...c, modifieParUserId: userId };
    await tx
      .insert(conditionsSituations)
      .values({ id: newId(), organizationId, projetId, ...valeurs })
      .onConflictDoUpdate({
        target: [conditionsSituations.organizationId, conditionsSituations.projetId],
        set: { ...valeurs, deletedAt: null, updatedAt: new Date(), version: sql`${conditionsSituations.version} + 1` },
      });
    await journaliser(tx, organizationId, userId, "projet.situations.conditions", "conditions_situations", projetId, { ...c });
  });
}

export interface NouvelleSituation {
  projetId: string;
  /** Cumul HT des travaux exécutés à la date d'arrêté. */
  cumulTravauxHt: number;
  /** AAAA-MM-JJ. */
  arreteeAu: string;
  observations?: string | null;
}

/**
 * Établit la situation suivante d'un projet : le décompte part du cumul
 * FIGÉ de la précédente, le numéro s'attribue dans la même transaction. La
 * ligne des conditions est verrouillée : deux situations établies en même
 * temps sur un projet passent l'une après l'autre.
 */
export async function etablirSituationPour(organizationId: string, userId: string, s: NouvelleSituation): Promise<{ id: string; numero: string; rang: number }> {
  if (!DATE_ISO.test(s.arreteeAu)) throw new Error("Indiquez la date d'arrêté des travaux.");
  const observations = s.observations?.trim() ? s.observations.trim().slice(0, 1000) : null;
  return db.transaction(async (tx) => {
    const [projet] = await tx
      .select({ id: projets.id, statut: projets.statut })
      .from(projets)
      .where(and(eq(projets.id, s.projetId), eq(projets.organizationId, organizationId), isNull(projets.deletedAt)));
    if (!projet) throw new Error("Projet introuvable.");
    if (projet.statut === "annule") throw new Error("Ce projet est annulé : il ne reçoit plus de situation.");
    const [ligne] = await tx
      .select()
      .from(conditionsSituations)
      .where(and(eq(conditionsSituations.organizationId, organizationId), eq(conditionsSituations.projetId, s.projetId), isNull(conditionsSituations.deletedAt)))
      .for("update");
    if (!ligne) throw new Error("Fixez d'abord les conditions du marché : montant HT, retenue de garantie, avance, TVA.");
    const conditions = versConditions(ligne);

    const [derniere] = await tx
      .select({ rang: situationsTravaux.rang, arreteeAu: situationsTravaux.arreteeAu, decompte: situationsTravaux.decompte })
      .from(situationsTravaux)
      .where(actives(s.projetId, organizationId))
      .orderBy(desc(situationsTravaux.rang))
      .limit(1);
    if (derniere && s.arreteeAu < derniere.arreteeAu) throw new Error("La date d'arrêté précède celle de la situation précédente.");
    const precedent = derniere ? lireCumul((derniere.decompte as { cumul?: unknown }).cumul) : CUMUL_NUL;
    const decompte = decompter(s.cumulTravauxHt, precedent, conditions);
    const rang = (derniere?.rang ?? 0) + 1;

    const [o] = await tx.select({ fuseau: organizations.timezone }).from(organizations).where(eq(organizations.id, organizationId));
    const annee = jourLocal(new Date(), o?.fuseau ?? fuseauEntreprise()).slice(0, 4);
    const numero = await prochainNumero(tx, organizationId, { cle: "situation_travaux", prefix: `${PREFIXE_SITUATION}-${annee}-`, padding: 5, periode: annee });
    const id = newId();
    await tx.insert(situationsTravaux).values({
      id,
      organizationId,
      projetId: s.projetId,
      numero,
      rang,
      arreteeAu: s.arreteeAu,
      cumulTravauxHt: decompte.cumul.travauxHt,
      netAPayer: decompte.periode.netAPayer,
      decompte,
      conditions,
      observations,
      creeParUserId: userId,
    });
    await journaliser(tx, organizationId, userId, "projet.situations.etablir", "situation_travaux", id, {
      numero,
      rang,
      cumulTravauxHt: decompte.cumul.travauxHt,
      netAPayer: decompte.periode.netAPayer,
    });
    return { id, numero, rang };
  });
}

/**
 * Annule une situation : seulement la dernière du projet, car la suivante
 * part de son cumul. Le numéro reste, le rang se libère.
 */
export async function annulerSituationPour(organizationId: string, userId: string, id: string, motif: string): Promise<{ numero: string }> {
  const m = motif.trim();
  if (m.length < 3) throw new Error("Indiquez le motif de l'annulation.");
  return db.transaction(async (tx) => {
    const [s] = await tx
      .select({ numero: situationsTravaux.numero, projetId: situationsTravaux.projetId, rang: situationsTravaux.rang, annuleeLe: situationsTravaux.annuleeLe })
      .from(situationsTravaux)
      .where(and(eq(situationsTravaux.id, id), eq(situationsTravaux.organizationId, organizationId), isNull(situationsTravaux.deletedAt)));
    if (!s) throw new Error("Situation introuvable.");
    if (s.annuleeLe) throw new Error("Cette situation est déjà annulée.");
    // Même verrou que l'établissement : on n'annule pas pendant qu'une suivante s'établit.
    await tx
      .select({ id: conditionsSituations.id })
      .from(conditionsSituations)
      .where(and(eq(conditionsSituations.organizationId, organizationId), eq(conditionsSituations.projetId, s.projetId)))
      .for("update");
    const [derniere] = await tx
      .select({ rang: situationsTravaux.rang })
      .from(situationsTravaux)
      .where(actives(s.projetId, organizationId))
      .orderBy(desc(situationsTravaux.rang))
      .limit(1);
    if (derniere && derniere.rang !== s.rang) throw new Error("Seule la dernière situation s'annule : la suivante part de son cumul.");
    const [facture] = await tx
      .select({ numero: piecesCommerciales.numero })
      .from(piecesCommerciales)
      .where(and(eq(piecesCommerciales.organizationId, organizationId), eq(piecesCommerciales.situationId, id), ne(piecesCommerciales.statut, "annulee"), isNull(piecesCommerciales.deletedAt)));
    if (facture) throw new Error(`Cette situation est facturée (${facture.numero ?? "brouillon"}) : annulez d'abord la facture.`);
    await tx
      .update(situationsTravaux)
      .set({ annuleeLe: new Date(), motifAnnulation: m.slice(0, 300), updatedAt: new Date(), version: sql`${situationsTravaux.version} + 1` })
      .where(and(eq(situationsTravaux.id, id), eq(situationsTravaux.organizationId, organizationId)));
    await journaliser(tx, organizationId, userId, "projet.situations.annuler", "situation_travaux", id, { numero: s.numero, motif: m });
    return { numero: s.numero };
  });
}

export interface ResumeSituation {
  id: string;
  numero: string;
  rang: number;
  arreteeAu: string;
  cumulTravauxHt: number;
  netAPayer: number;
  avancementBp: number;
  annulee: boolean;
  motifAnnulation: string | null;
}

/** Les situations d'un projet, dans l'ordre ; les annulées à leur place, signalées. */
export async function listerSituations(organizationId: string, projetId: string): Promise<ResumeSituation[]> {
  const lignes = await db
    .select()
    .from(situationsTravaux)
    .where(and(eq(situationsTravaux.organizationId, organizationId), eq(situationsTravaux.projetId, projetId), isNull(situationsTravaux.deletedAt)))
    .orderBy(asc(situationsTravaux.rang), asc(situationsTravaux.createdAt));
  return lignes.map((l) => ({
    id: l.id,
    numero: l.numero,
    rang: l.rang,
    arreteeAu: l.arreteeAu,
    cumulTravauxHt: l.cumulTravauxHt,
    netAPayer: l.netAPayer,
    avancementBp: Number((l.decompte as Partial<Decompte>).avancementBp ?? 0),
    annulee: l.annuleeLe !== null,
    motifAnnulation: l.motifAnnulation,
  }));
}

export interface DetailSituation extends ResumeSituation {
  projetId: string;
  projet: { code: string; nom: string; clientNom: string | null };
  decompte: Decompte;
  conditions: ConditionsSituation;
  observations: string | null;
  creeLe: Date;
}

export async function situationDe(organizationId: string, id: string): Promise<DetailSituation | null> {
  const [ligne] = await db
    .select({ s: situationsTravaux, code: projets.code, nom: projets.nom, clientNom: tiers.nom })
    .from(situationsTravaux)
    .innerJoin(projets, eq(projets.id, situationsTravaux.projetId))
    .leftJoin(tiers, eq(tiers.id, projets.clientId))
    .where(and(eq(situationsTravaux.id, id), eq(situationsTravaux.organizationId, organizationId), isNull(situationsTravaux.deletedAt)));
  if (!ligne) return null;
  const l = ligne.s;
  const d = l.decompte as Partial<Decompte>;
  const decompte: Decompte = {
    cumul: lireCumul(d.cumul),
    precedent: lireCumul(d.precedent),
    periode: lireCumul(d.periode),
    avancementBp: Number(d.avancementBp ?? 0),
    avanceRestante: Number(d.avanceRestante ?? 0),
  };
  return {
    id: l.id,
    projetId: l.projetId,
    projet: { code: ligne.code, nom: ligne.nom, clientNom: ligne.clientNom },
    numero: l.numero,
    rang: l.rang,
    arreteeAu: l.arreteeAu,
    cumulTravauxHt: l.cumulTravauxHt,
    netAPayer: l.netAPayer,
    avancementBp: decompte.avancementBp,
    annulee: l.annuleeLe !== null,
    motifAnnulation: l.motifAnnulation,
    decompte,
    conditions: { ...conditionsDefaut(), montantMarcheHt: 0, ...(l.conditions as Partial<ConditionsSituation>) },
    observations: l.observations,
    creeLe: l.createdAt,
  };
}
