import "server-only";

import { and, asc, count, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { contrepasser, ecritureBonPaiement, type Ecriture, type MoyenBonPaiement } from "@/lib/comptabilite/ecritures";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";
import { enregistrerEcritureDans } from "@/modules/comptabilite/enregistrement";
import { ecritures, lignesEcriture } from "@/modules/comptabilite/schema";

import { bonToucheArgent } from "./paie";
import { bonsPaiement, workers } from "./schema";

/**
 * Corriger un bon de paiement d'intervenant après coup.
 *
 * Le bon a passé son écriture au versement : on ne la réécrit jamais, on la
 * contrepasse, datée du jour. Modifier le montant ou le moyen contrepasse
 * l'ancienne et en passe une nouvelle ; annuler la contrepasse et laisse le
 * bon visible, barré ; supprimer le met à la corbeille, après contre-passation
 * s'il ne l'était pas déjà. Le numéro n'est jamais réattribué.
 */

type Bon = typeof bonsPaiement.$inferSelect;

const aujourdhui = () => new Date().toISOString().slice(0, 10);

async function bonVerrouille(tx: Transaction, organizationId: string, id: string): Promise<Bon & { intervenant: string }> {
  const [b] = await tx
    .select()
    .from(bonsPaiement)
    .where(and(eq(bonsPaiement.id, id), eq(bonsPaiement.organizationId, organizationId), isNull(bonsPaiement.deletedAt)))
    .for("update");
  if (!b) throw new Error("Bon de paiement introuvable.");
  const [w] = await tx.select({ code: workers.code, nom: workers.nom }).from(workers).where(eq(workers.id, b.workerId));
  return { ...b, intervenant: w ? `${w.code} ${w.nom}` : "Intervenant" };
}

/** Relit l'écriture du bon telle qu'elle a été passée. */
async function ecritureDuBon(tx: Transaction, organizationId: string, b: Bon): Promise<Ecriture> {
  if (!b.ecritureNumero) throw new Error(`${b.numero} n'a pas d'écriture.`);
  const [e] = await tx
    .select({ id: ecritures.id, journal: ecritures.journal, date: ecritures.dateEcriture, piece: ecritures.pieceNumero, libelle: ecritures.libelle })
    .from(ecritures)
    .where(and(eq(ecritures.organizationId, organizationId), eq(ecritures.numero, b.ecritureNumero), eq(ecritures.pieceId, b.id)));
  if (!e) throw new Error(`L'écriture ${b.ecritureNumero} du bon ${b.numero} est introuvable.`);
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

/** Pièces des écritures de correction : BP-00012-2, -3… à la suite de celles déjà passées. */
async function pieceSuivante(tx: Transaction, organizationId: string, b: Bon): Promise<(decalage: number) => string> {
  const [r] = await tx
    .select({ n: count() })
    .from(ecritures)
    .where(and(eq(ecritures.organizationId, organizationId), eq(ecritures.origine, "bon_paiement"), eq(ecritures.pieceId, b.id)));
  const passees = Number(r?.n ?? 0);
  return (decalage) => `${b.numero}-${passees + 1 + decalage}`;
}

async function passer(tx: Transaction, organizationId: string, userId: string, bonId: string, ecriture: Ecriture): Promise<string> {
  return enregistrerEcritureDans(tx, ecriture, { organizationId, userId, origine: "bon_paiement", pieceId: bonId, exercice: ecriture.date.slice(0, 4), dateIso: ecriture.date });
}

async function journaliser(tx: Transaction, organizationId: string, userId: string, action: string, id: string, avant: unknown, apres: unknown) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "bon_paiement", entityId: id, before: avant, after: apres });
}

const resume = (b: Pick<Bon, "numero" | "montant" | "moyen" | "reference" | "notes" | "ecritureNumero">) => ({
  numero: b.numero,
  montant: b.montant,
  moyen: b.moyen,
  reference: b.reference,
  notes: b.notes,
  ecriture: b.ecritureNumero,
});

export interface CorrectionBon {
  montant: number;
  moyen: MoyenBonPaiement;
  reference: string | null;
  notes: string | null;
}

/**
 * Modifie un bon. Montant ou moyen changés : l'écriture est contrepassée et
 * une nouvelle passée, datées du jour. Référence et notes seules : aucune
 * écriture. Un bon annulé ne se modifie plus.
 */
export async function modifierBonPaiementDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  c: CorrectionBon,
  userId: string,
): Promise<{ numero: string; correction: { contrepassee: string; nouvelle: string } | null }> {
  if (!Number.isInteger(c.montant) || c.montant <= 0) throw new Error("Un bon de paiement sans montant n'a rien à verser.");
  const avant = await bonVerrouille(tx, organizationId, id);
  if (avant.annuleLe) throw new Error(`${avant.numero} est annulé : il ne se modifie plus.`);

  let correction: { contrepassee: string; nouvelle: string } | null = null;
  if (bonToucheArgent(avant, c)) {
    const date = aujourdhui();
    const piece = await pieceSuivante(tx, organizationId, avant);
    const origine = await ecritureDuBon(tx, organizationId, avant);
    const contrepassee = await passer(tx, organizationId, userId, avant.id, contrepasser(origine, piece(0), `Bon ${avant.numero} rectifié — annulation de l'écriture ${avant.ecritureNumero}`, date));
    const refaite = ecritureBonPaiement({ numero: avant.numero, date, intervenant: avant.intervenant, montant: c.montant, moyen: c.moyen });
    const nouvelle = await passer(tx, organizationId, userId, avant.id, { ...refaite, piece: piece(1) });
    correction = { contrepassee, nouvelle };
  }

  const apres = { montant: c.montant, moyen: c.moyen, reference: c.reference, notes: c.notes, ecritureNumero: correction?.nouvelle ?? avant.ecritureNumero };
  await tx
    .update(bonsPaiement)
    .set({ ...apres, updatedAt: new Date(), version: sql`${bonsPaiement.version} + 1` })
    .where(eq(bonsPaiement.id, avant.id));
  await journaliser(tx, organizationId, userId, "bon-paiement.modifier", avant.id, resume(avant), {
    ...resume({ ...avant, ...apres }),
    ...(correction ? { contrepassee: correction.contrepassee } : {}),
  });
  return { numero: avant.numero, correction };
}

/**
 * Annule un bon, motif obligatoire : son écriture est contrepassée, datée du
 * jour — l'argent revient en caisse —, et il ne compte plus dans ce qui a été
 * réglé à l'intervenant. Il garde son numéro et reste visible, barré.
 */
export async function annulerBonPaiementDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  motif: string,
  userId: string,
): Promise<{ numero: string; montant: number; contrepassee: string }> {
  if (motif.trim().length < 3) throw new Error("Indiquez le motif de l'annulation.");
  const b = await bonVerrouille(tx, organizationId, id);
  if (b.annuleLe) throw new Error(`${b.numero} est déjà annulé.`);
  const piece = await pieceSuivante(tx, organizationId, b);
  const origine = await ecritureDuBon(tx, organizationId, b);
  const contrepassee = await passer(tx, organizationId, userId, b.id, contrepasser(origine, piece(0), `Bon ${b.numero} annulé — annulation de l'écriture ${b.ecritureNumero}`, aujourdhui()));
  await tx
    .update(bonsPaiement)
    .set({
      annuleLe: new Date(),
      annuleParUserId: userId,
      motifAnnulation: motif.trim().slice(0, 300),
      annulationEcriture: contrepassee,
      updatedAt: new Date(),
      version: sql`${bonsPaiement.version} + 1`,
    })
    .where(eq(bonsPaiement.id, b.id));
  await journaliser(tx, organizationId, userId, "bon-paiement.annuler", b.id, resume(b), { numero: b.numero, motif: motif.trim(), contrepassee });
  return { numero: b.numero, montant: b.montant, contrepassee };
}

/**
 * Met un bon à la corbeille (`deleted_at`). S'il n'était pas annulé, son
 * écriture est d'abord contrepassée : l'argent revient en caisse. Le numéro
 * n'est jamais réattribué ; le journal d'audit garde le bon.
 */
export async function supprimerBonPaiementDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  userId: string,
): Promise<{ numero: string; montant: number; contrepassee: string | null }> {
  const b = await bonVerrouille(tx, organizationId, id);
  let contrepassee: string | null = null;
  if (!b.annuleLe) {
    const piece = await pieceSuivante(tx, organizationId, b);
    const origine = await ecritureDuBon(tx, organizationId, b);
    contrepassee = await passer(tx, organizationId, userId, b.id, contrepasser(origine, piece(0), `Bon ${b.numero} supprimé — annulation de l'écriture ${b.ecritureNumero}`, aujourdhui()));
  }
  await tx
    .update(bonsPaiement)
    .set({ deletedAt: new Date(), updatedAt: new Date(), version: sql`${bonsPaiement.version} + 1` })
    .where(eq(bonsPaiement.id, b.id));
  await journaliser(tx, organizationId, userId, "bon-paiement.supprimer", b.id, resume(b), { numero: b.numero, supprime: true, contrepassee });
  return { numero: b.numero, montant: b.montant, contrepassee };
}

export interface BonPaiementListe {
  id: string;
  numero: string;
  workerId: string;
  intervenant: string;
  code: string;
  qualification: string;
  affectation: string | null;
  montant: number;
  moyen: MoyenBonPaiement;
  reference: string | null;
  notes: string | null;
  ecritureNumero: string | null;
  payeLe: Date;
  saisiPar: string | null;
  creeLe: Date;
  modifieLe: Date;
  annuleLe: Date | null;
  motifAnnulation: string | null;
  annulationEcriture: string | null;
}

/** Les bons de paiement, du plus récent au plus ancien, annulés compris (barrés). */
export async function listerBonsPaiement(organizationId: string, limite = 200): Promise<BonPaiementListe[]> {
  const lignes = await db.execute<{
    id: string;
    numero: string;
    worker_id: string;
    intervenant: string;
    code: string;
    qualification: string;
    affectation: string | null;
    montant: string;
    moyen: MoyenBonPaiement;
    reference: string | null;
    notes: string | null;
    ecriture_numero: string | null;
    paye_le: string | Date;
    saisi_par: string | null;
    created_at: string | Date;
    updated_at: string | Date;
    annule_le: string | Date | null;
    motif_annulation: string | null;
    annulation_ecriture: string | null;
  }>(sql`
    select b.id, b.numero, b.worker_id, w.nom as intervenant, w.code, w.qualification, w.affectation, b.montant, b.moyen, b.reference, b.notes,
           b.ecriture_numero, b.paye_le, u.full_name as saisi_par, b.created_at, b.updated_at, b.annule_le, b.motif_annulation, b.annulation_ecriture
    from bons_paiement b
      join workers w on w.id = b.worker_id
      left join users u on u.id = b.user_id
    where b.organization_id = ${organizationId} and b.deleted_at is null
    order by b.paye_le desc, b.numero desc
    limit ${limite}
  `);
  const date = (v: string | Date) => (v instanceof Date ? v : new Date(v));
  return lignes.map((l) => ({
    id: l.id,
    numero: l.numero,
    workerId: l.worker_id,
    intervenant: l.intervenant,
    code: l.code,
    qualification: l.qualification,
    affectation: l.affectation,
    montant: Number(l.montant),
    moyen: l.moyen,
    reference: l.reference,
    notes: l.notes,
    ecritureNumero: l.ecriture_numero,
    payeLe: date(l.paye_le),
    saisiPar: l.saisi_par,
    creeLe: date(l.created_at),
    modifieLe: date(l.updated_at),
    annuleLe: l.annule_le ? date(l.annule_le) : null,
    motifAnnulation: l.motif_annulation,
    annulationEcriture: l.annulation_ecriture,
  }));
}
