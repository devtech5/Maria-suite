import "server-only";

import { and, asc, count, eq, isNull, sql } from "drizzle-orm";

import { auditLogs } from "@/db/schema";
import { contrepasser, type Ecriture } from "@/lib/comptabilite/ecritures";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";
import { enregistrerEcritureDans } from "@/modules/comptabilite/enregistrement";
import { ecritures, lignesEcriture } from "@/modules/comptabilite/schema";

import { ecritureAvance, refusMontantAvance, resteAvance } from "./calcul";
import { compteDe, exigerProvision } from "./creation";
import { avancesTresorerie, regularisationsAvance } from "./schema";

/**
 * Corriger une avance au personnel après coup.
 *
 * La remise a passé son écriture, chaque justification et chaque
 * remboursement la leur : on ne les réécrit jamais, on les contrepasse,
 * datées du jour. Modifier le montant ou la caisse contrepasse la remise et
 * en passe une nouvelle ; annuler contrepasse la remise ET ses
 * régularisations — tout l'argent revient là d'où il venait — et laisse
 * l'avance visible, barrée ; supprimer la met à la corbeille, après les
 * mêmes contre-passations si elle n'était pas annulée.
 */

type Avance = typeof avancesTresorerie.$inferSelect;

const aujourdhui = () => new Date().toISOString().slice(0, 10);

async function avanceVerrouillee(tx: Transaction, organizationId: string, id: string): Promise<Avance> {
  const [a] = await tx
    .select()
    .from(avancesTresorerie)
    .where(and(eq(avancesTresorerie.id, id), eq(avancesTresorerie.organizationId, organizationId), isNull(avancesTresorerie.deletedAt)))
    .for("update");
  if (!a) throw new Error("Avance introuvable.");
  return a;
}

/** Relit une écriture de l'avance telle qu'elle a été passée. */
async function lireEcriture(tx: Transaction, organizationId: string, numero: string, avanceId: string): Promise<Ecriture> {
  const [e] = await tx
    .select({ id: ecritures.id, journal: ecritures.journal, date: ecritures.dateEcriture, piece: ecritures.pieceNumero, libelle: ecritures.libelle })
    .from(ecritures)
    .where(and(eq(ecritures.organizationId, organizationId), eq(ecritures.numero, numero), eq(ecritures.pieceId, avanceId)));
  if (!e) throw new Error(`L'écriture ${numero} est introuvable.`);
  const lignes = await tx
    .select({ compte: lignesEcriture.compte, libelleCompte: lignesEcriture.libelleCompte, auxiliaire: lignesEcriture.auxiliaire, debit: lignesEcriture.debit, credit: lignesEcriture.credit })
    .from(lignesEcriture)
    .where(and(eq(lignesEcriture.ecritureId, e.id), eq(lignesEcriture.organizationId, organizationId)))
    .orderBy(asc(lignesEcriture.ordre));
  return {
    journal: e.journal,
    date: String(e.date).slice(0, 10),
    piece: e.piece,
    libelle: e.libelle,
    lignes: lignes.map((l) => ({ compte: l.compte, libelleCompte: l.libelleCompte, ...(l.auxiliaire ? { auxiliaire: l.auxiliaire } : {}), debit: Number(l.debit), credit: Number(l.credit) })),
  };
}

/** Pièces des écritures de correction : AV-2026-00004-C1, -C2… à la suite de celles déjà passées. */
async function pieceSuivante(tx: Transaction, organizationId: string, a: Avance): Promise<() => string> {
  const [r] = await tx
    .select({ n: count() })
    .from(ecritures)
    .where(and(eq(ecritures.organizationId, organizationId), eq(ecritures.origine, "avance"), eq(ecritures.pieceId, a.id), sql`${ecritures.pieceNumero} like ${`${a.numero}-C%`}`));
  let rang = Number(r?.n ?? 0);
  return () => `${a.numero}-C${++rang}`;
}

async function passer(tx: Transaction, organizationId: string, userId: string, avanceId: string, ecriture: Ecriture): Promise<string> {
  return enregistrerEcritureDans(tx, ecriture, { organizationId, userId, origine: "avance", pieceId: avanceId, exercice: ecriture.date.slice(0, 4), dateIso: ecriture.date });
}

async function journaliser(tx: Transaction, organizationId: string, userId: string, action: string, id: string, avant: unknown, apres: unknown) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "avance", entityId: id, before: avant, after: apres });
}

async function regularisationsDe(tx: Transaction, a: Avance) {
  return tx
    .select({ montant: regularisationsAvance.montant, ecriture: regularisationsAvance.ecriture })
    .from(regularisationsAvance)
    .where(and(eq(regularisationsAvance.avanceId, a.id), isNull(regularisationsAvance.deletedAt)))
    .orderBy(asc(regularisationsAvance.createdAt));
}

const resume = (a: Pick<Avance, "numero" | "caisseId" | "montant" | "motif" | "echeance" | "statut" | "ecriture">) => ({
  numero: a.numero,
  caisseId: a.caisseId,
  montant: a.montant,
  motif: a.motif,
  echeance: a.echeance,
  statut: a.statut,
  ecriture: a.ecriture,
});

/**
 * Contrepasse la remise puis chaque régularisation, de la plus récente à la
 * plus ancienne : tout l'argent revient là d'où il venait. Rend le numéro de
 * la contre-passation de la remise.
 */
async function toutContrepasser(tx: Transaction, organizationId: string, userId: string, a: Avance, raison: string): Promise<string> {
  const date = aujourdhui();
  const piece = await pieceSuivante(tx, organizationId, a);
  const regs = await regularisationsDe(tx, a);
  for (const r of [...regs].reverse()) {
    const origine = await lireEcriture(tx, organizationId, r.ecriture, a.id);
    await passer(tx, organizationId, userId, a.id, contrepasser(origine, piece(), `Avance ${a.numero} ${raison} — annulation de l'écriture ${r.ecriture}`, date));
  }
  const remise = await lireEcriture(tx, organizationId, a.ecriture, a.id);
  return passer(tx, organizationId, userId, a.id, contrepasser(remise, piece(), `Avance ${a.numero} ${raison} — annulation de l'écriture ${a.ecriture}`, date));
}

export interface CorrectionAvance {
  caisseId: string;
  montant: number;
  motif: string;
  echeance: string | null;
}

/**
 * Modifie une avance. Montant ou caisse changés : la remise est contrepassée
 * et une nouvelle passée, datées du jour ; le montant ne descend pas sous ce
 * qui est déjà justifié ou rendu, et l'avance se solde ou se rouvre selon ce
 * qui reste. Motif et échéance seuls : aucune écriture.
 */
export async function modifierAvanceDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  c: CorrectionAvance,
  userId: string,
): Promise<{ numero: string; reste: number; correction: { contrepassee: string; nouvelle: string } | null }> {
  if (c.motif.trim().length < 3) throw new Error("Dites à quoi sert l'avance.");
  const avant = await avanceVerrouillee(tx, organizationId, id);
  if (avant.annuleLe) throw new Error(`${avant.numero} est annulée : elle ne se modifie plus.`);
  const regs = await regularisationsDe(tx, avant);
  const regularise = regs.reduce((s, r) => s + r.montant, 0);
  const refus = refusMontantAvance(c.montant, regularise);
  if (refus) throw new Error(refus);

  let correction: { contrepassee: string; nouvelle: string } | null = null;
  let ecriture = avant.ecriture;
  if (c.montant !== avant.montant || c.caisseId !== avant.caisseId) {
    const date = aujourdhui();
    const piece = await pieceSuivante(tx, organizationId, avant);
    const origine = await lireEcriture(tx, organizationId, avant.ecriture, avant.id);
    const contrepassee = await passer(tx, organizationId, userId, avant.id, contrepasser(origine, piece(), `Avance ${avant.numero} rectifiée — annulation de l'écriture ${avant.ecriture}`, date));
    // L'ancienne remise est revenue en caisse : la nouvelle doit y être.
    const caisse = await compteDe(tx, organizationId, c.caisseId);
    if (caisse.nature === "banque") throw new Error("Une avance se remet en espèces ou en mobile money, pas depuis la banque.");
    await exigerProvision(tx, organizationId, caisse, c.montant);
    const refaite = ecritureAvance({ numero: avant.numero, date, caisse, montant: c.montant, beneficiaire: avant.beneficiaire });
    const nouvelle = await passer(tx, organizationId, userId, avant.id, { ...refaite, piece: piece() });
    correction = { contrepassee, nouvelle };
    ecriture = nouvelle;
  }

  const reste = resteAvance(c.montant, regs);
  const soldee = reste === 0;
  const apres = {
    caisseId: c.caisseId,
    montant: c.montant,
    motif: c.motif.trim(),
    echeance: c.echeance,
    ecriture,
    statut: soldee ? ("soldee" as const) : ("ouverte" as const),
  };
  await tx
    .update(avancesTresorerie)
    .set({
      ...apres,
      soldeeLe: soldee ? (avant.soldeeLe ?? new Date()) : null,
      updatedAt: new Date(),
      version: sql`${avancesTresorerie.version} + 1`,
    })
    .where(eq(avancesTresorerie.id, avant.id));
  await journaliser(tx, organizationId, userId, "avance.modifier", avant.id, resume(avant), {
    ...resume({ ...avant, ...apres }),
    ...(correction ? { contrepassee: correction.contrepassee } : {}),
  });
  return { numero: avant.numero, reste, correction };
}

/**
 * Annule une avance, motif obligatoire : la remise et ses régularisations
 * sont contrepassées, datées du jour. Elle garde son numéro, reste visible,
 * barrée, et ne compte plus parmi les avances à régulariser.
 */
export async function annulerAvanceDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  motif: string,
  userId: string,
): Promise<{ numero: string; montant: number; contrepassee: string }> {
  if (motif.trim().length < 3) throw new Error("Indiquez le motif de l'annulation.");
  const a = await avanceVerrouillee(tx, organizationId, id);
  if (a.annuleLe) throw new Error(`${a.numero} est déjà annulée.`);
  const contrepassee = await toutContrepasser(tx, organizationId, userId, a, "annulée");
  await tx
    .update(avancesTresorerie)
    .set({
      annuleLe: new Date(),
      annuleParUserId: userId,
      motifAnnulation: motif.trim().slice(0, 300),
      annulationEcriture: contrepassee,
      updatedAt: new Date(),
      version: sql`${avancesTresorerie.version} + 1`,
    })
    .where(eq(avancesTresorerie.id, a.id));
  await journaliser(tx, organizationId, userId, "avance.annuler", a.id, resume(a), { numero: a.numero, motif: motif.trim(), contrepassee });
  return { numero: a.numero, montant: a.montant, contrepassee };
}

/**
 * Met une avance à la corbeille (`deleted_at`). Si elle n'était pas annulée,
 * la remise et ses régularisations sont d'abord contrepassées. Le numéro
 * n'est jamais réattribué ; le journal d'audit la garde.
 */
export async function supprimerAvanceDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  userId: string,
): Promise<{ numero: string; montant: number; contrepassee: string | null }> {
  const a = await avanceVerrouillee(tx, organizationId, id);
  const contrepassee = a.annuleLe ? null : await toutContrepasser(tx, organizationId, userId, a, "supprimée");
  await tx
    .update(avancesTresorerie)
    .set({ deletedAt: new Date(), updatedAt: new Date(), version: sql`${avancesTresorerie.version} + 1` })
    .where(eq(avancesTresorerie.id, a.id));
  await journaliser(tx, organizationId, userId, "avance.supprimer", a.id, resume(a), { numero: a.numero, supprimee: true, contrepassee });
  return { numero: a.numero, montant: a.montant, contrepassee };
}

