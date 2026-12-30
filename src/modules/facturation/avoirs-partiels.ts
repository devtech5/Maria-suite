import "server-only";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import { auditLogs } from "@/db/schema";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";
import { lettrerPiecesSoldees } from "@/modules/comptabilite/lettrage-auto";

import { lignesAvoirPartiel } from "./calcul";
import { alignerLignesAvoir, avoirsPartielsDe, client, emettreDans, enregistrerBrouillonDans, lirePiece } from "./creation";
import { lignesPiece, piecesCommerciales, reglementsPiece } from "./schema";

/**
 * Avoir partiel : le client rend deux sacs sur dix, la facture reste due pour
 * les huit autres. L'avoir reprend des QUANTITÉS de lignes facturées, à leur
 * prix ; il passe son écriture et rentre la marchandise suivie en stock.
 *
 * Il ne dépasse jamais le reste dû : rendre de l'argent déjà reçu est une autre
 * décision (annulation, ou rectification de la facture).
 */

/** Écart toléré entre l'avoir et le reste dû : l'arrondi de TVA de plusieurs avoirs. */
const ARRONDI = 2;

async function regleDe(tx: Transaction, factureId: string): Promise<number> {
  const [r] = await tx
    .select({ total: sql<string>`coalesce(sum(${reglementsPiece.montant}), 0)` })
    .from(reglementsPiece)
    .where(and(eq(reglementsPiece.pieceId, factureId), isNull(reglementsPiece.deletedAt), isNull(reglementsPiece.annuleLe)));
  return Number(r?.total ?? 0);
}

/** Quantités déjà reprises par ligne de facture, avoirs annulés exclus. */
async function dejaReprises(tx: Transaction, avoirs: { id: string }[]): Promise<Map<string, number>> {
  if (avoirs.length === 0) return new Map();
  const lignes = await tx
    .select({ origine: lignesPiece.ligneOrigineId, quantite: lignesPiece.quantite })
    .from(lignesPiece)
    .where(and(inArray(lignesPiece.pieceId, avoirs.map((a) => a.id)), isNull(lignesPiece.deletedAt)));
  const cumul = new Map<string, number>();
  for (const l of lignes) if (l.origine) cumul.set(l.origine, (cumul.get(l.origine) ?? 0) + l.quantite);
  return cumul;
}

/** Refait, depuis ses avoirs émis, ce que la facture porte d'avoirs partiels. Rend le nouveau reste dû. */
export async function recalculerAvoirsDans(tx: Transaction, organizationId: string, factureId: string): Promise<{ reste: number; avoirs: string[] }> {
  const { piece } = await lirePiece(tx, organizationId, factureId);
  const avoirs = await avoirsPartielsDe(tx, organizationId, factureId);
  const du = piece.totalTtc - piece.retenueGarantie - piece.avanceImputee - (await regleDe(tx, factureId));
  const ttc = Math.min(du, avoirs.reduce((s, a) => s + a.totalTtc, 0));
  const ht = Math.min(piece.totalHt, avoirs.reduce((s, a) => s + a.totalHt, 0));
  await tx
    .update(piecesCommerciales)
    .set({ avoirsPartiels: ttc, avoirsPartielsHt: ht, updatedAt: new Date(), version: sql`${piecesCommerciales.version} + 1` })
    .where(eq(piecesCommerciales.id, factureId));
  return { reste: du - ttc, avoirs: avoirs.map((a) => a.id) };
}

export async function creerAvoirPartielDans(
  tx: Transaction,
  organizationId: string,
  factureId: string,
  demande: { motif: string; lignes: { ligneId: string; quantite: number }[] },
  acteur: { userId: string; annule: boolean; administre: boolean },
): Promise<{ id: string; avoir: string; facture: string; montant: number; reste: number }> {
  const motif = demande.motif.trim();
  if (motif.length < 3) throw new Error("Indiquez le motif de l'avoir.");
  if (!acteur.annule && !acteur.administre) throw new Error("Droit insuffisant pour établir un avoir.");
  const { piece, lignes } = await lirePiece(tx, organizationId, factureId);
  if (piece.nature !== "facture" || piece.statut !== "emise") throw new Error("Seule une facture émise reçoit un avoir.");
  if (piece.situationId) throw new Error(`${piece.numero} facture une situation de travaux : corrigez la situation, puis refacturez-la.`);

  const reprises = lignesAvoirPartiel(lignes, await dejaReprises(tx, await avoirsPartielsDe(tx, organizationId, factureId)), demande.lignes);
  const { id } = await enregistrerBrouillonDans(
    tx,
    organizationId,
    {
      nature: "avoir",
      clientId: piece.clientId,
      projetId: piece.projetId,
      datePiece: new Date().toISOString().slice(0, 10),
      depotId: piece.depotId,
      notes: `Avoir partiel sur la facture ${piece.numero} : ${motif.slice(0, 300)}`,
      commercialId: piece.commercialId,
      lignes: reprises.map((r) => ({
        articleId: r.ligne.articleId,
        designation: r.ligne.designation,
        quantite: r.quantite,
        prixUnitaireHt: r.ligne.prixUnitaireHt,
        remise: r.remise,
      })),
    },
    acteur.userId,
  );
  await tx.update(piecesCommerciales).set({ origineId: factureId, contactId: piece.contactId, contactNom: piece.contactNom }).where(eq(piecesCommerciales.id, id));
  await alignerLignesAvoir(tx, id, reprises.map((r) => r.ligne));

  const [{ montant }] = await tx.select({ montant: piecesCommerciales.totalTtc }).from(piecesCommerciales).where(eq(piecesCommerciales.id, id));
  const resteAvant = (piece.netAPayer ?? piece.totalTtc) - (await regleDe(tx, factureId));
  if (montant <= 0) throw new Error("Un avoir de zéro ne s'émet pas.");
  if (montant > resteAvant + ARRONDI) {
    throw new Error(
      `L'avoir (${montant.toLocaleString("fr-FR")}) dépasse le reste dû (${Math.max(0, resteAvant).toLocaleString("fr-FR")}) : le client a déjà payé cette part. Rectifiez la facture, ou annulez-la pour le rembourser.`,
    );
  }

  const { numero } = await emettreDans(tx, organizationId, id, acteur.userId);
  const { reste, avoirs } = await recalculerAvoirsDans(tx, organizationId, factureId);
  const fiche = await client(tx, organizationId, piece.clientId);
  if (reste === 0 && fiche.compte) await lettrerPiecesSoldees(tx, organizationId, [factureId, ...avoirs], fiche.compte);
  await tx.insert(auditLogs).values({
    id: newId(),
    organizationId,
    userId: acteur.userId,
    action: "facture.avoir_partiel",
    entityType: "piece_commerciale",
    entityId: factureId,
    before: { numero: piece.numero, reste: resteAvant },
    after: { avoir: numero, montant, motif, reste },
  });
  return { id, avoir: numero, facture: piece.numero!, montant, reste };
}
