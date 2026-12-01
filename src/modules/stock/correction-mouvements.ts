import "server-only";

import { and, eq, inArray, isNull, or } from "drizzle-orm";

import { auditLogs } from "@/db/schema";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";

import { enregistrerMouvementDans, transfererDans } from "./creation";
import { mouvementsStock } from "./schema";

/**
 * Corriger un mouvement de stock saisi à la main.
 *
 * Un mouvement est immuable : on ne réécrit jamais sa quantité. L'annuler,
 * c'est enregistrer un contre-mouvement de quantité opposée (origine
 * `mouvement_annule`), daté du jour ; le modifier, c'est l'annuler puis en
 * saisir un nouveau ; le supprimer, c'est l'annuler puis mettre la ligne et
 * son contre-mouvement à la corbeille, qui se compensent. Un transfert
 * se traite d'un bloc, ses deux moitiés ensemble. Un mouvement né d'une
 * pièce (réception, facture, avoir) se corrige par sa pièce, jamais ici.
 */

type Mouvement = typeof mouvementsStock.$inferSelect;

export const ORIGINE_ANNULATION = "mouvement_annule";

async function journaliser(tx: Transaction, organizationId: string, userId: string, action: string, id: string, avant: unknown, apres: unknown) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "mouvement_stock", entityId: id, before: avant, after: apres });
}

/** Le mouvement et, pour un transfert, sa moitié jumelle ; verrouillés. */
async function operation(tx: Transaction, organizationId: string, id: string): Promise<Mouvement[]> {
  const [m] = await tx
    .select()
    .from(mouvementsStock)
    .where(and(eq(mouvementsStock.id, id), eq(mouvementsStock.organizationId, organizationId), isNull(mouvementsStock.deletedAt)))
    .for("update");
  if (!m) throw new Error("Mouvement introuvable.");
  if (m.origineType) {
    throw new Error(
      m.origineType === ORIGINE_ANNULATION
        ? "C'est un contre-mouvement d'annulation : il ne se corrige pas."
        : `Ce mouvement vient de la pièce ${m.piece} : corrigez la pièce elle-même.`,
    );
  }
  if (m.type !== "transfert" || !m.groupeId) return [m];
  return tx
    .select()
    .from(mouvementsStock)
    .where(and(eq(mouvementsStock.organizationId, organizationId), eq(mouvementsStock.groupeId, m.groupeId), isNull(mouvementsStock.deletedAt), isNull(mouvementsStock.origineType)))
    .for("update");
}

const resume = (m: Mouvement) => ({ piece: m.piece, type: m.type, depotId: m.depotId, articleId: m.articleId, quantite: m.quantite, coutUnitaire: m.coutUnitaire, motif: m.motif });

/** Enregistre les contre-mouvements et marque les lignes annulées. */
async function contrepasser(tx: Transaction, organizationId: string, lignes: Mouvement[], motif: string, userId: string): Promise<void> {
  const groupe = lignes.length > 1 ? newId() : null;
  for (const m of lignes) {
    await enregistrerMouvementDans(
      tx,
      organizationId,
      {
        depotId: m.depotId,
        articleId: m.articleId,
        type: m.type,
        quantite: -m.quantite,
        coutUnitaire: m.coutUnitaire,
        piece: `${m.piece}-A`,
        origineType: ORIGINE_ANNULATION,
        origineId: m.id,
        depotContrepartieId: m.depotContrepartieId,
        groupeId: groupe,
        motif: `Annulation ${m.piece} — ${motif}`,
      },
      userId,
    );
  }
  await tx
    .update(mouvementsStock)
    .set({ annuleLe: new Date(), motifAnnulation: motif, updatedAt: new Date() })
    .where(inArray(mouvementsStock.id, lignes.map((m) => m.id)));
}

/** Annule un mouvement manuel, motif obligatoire : contre-mouvement daté du jour. */
export async function annulerMouvementDans(tx: Transaction, organizationId: string, id: string, motif: string, userId: string): Promise<{ piece: string }> {
  if (motif.trim().length < 3) throw new Error("Indiquez le motif de l'annulation.");
  const lignes = await operation(tx, organizationId, id);
  if (lignes.some((m) => m.annuleLe)) throw new Error(`${lignes[0].piece} est déjà annulé.`);
  await contrepasser(tx, organizationId, lignes, motif.trim().slice(0, 200), userId);
  await journaliser(tx, organizationId, userId, "stock.mouvement.annuler", id, lignes.map(resume), { motif: motif.trim() });
  return { piece: lignes[0].piece };
}

export interface CorrectionMouvement {
  /** Quantité positive, en millièmes ; le sens reste celui du mouvement d'origine. */
  quantite: number;
  /** Coût unitaire d'une entrée ; ignoré pour une sortie (coût moyen du jour). */
  coutUnitaire?: number | null;
  motif?: string | null;
}

/**
 * Modifie un mouvement manuel : annulé par contre-mouvement, puis ressaisi
 * avec la nouvelle quantité, même article, mêmes dépôts, même sens, daté du
 * jour. La nouvelle ligne garde la pièce d'origine suivie de « -M ».
 */
export async function modifierMouvementDans(tx: Transaction, organizationId: string, id: string, c: CorrectionMouvement, userId: string): Promise<{ piece: string }> {
  if (!Number.isInteger(c.quantite) || c.quantite <= 0) throw new Error("La quantité doit être positive.");
  if (c.coutUnitaire != null && (!Number.isInteger(c.coutUnitaire) || c.coutUnitaire < 0)) throw new Error("Coût unitaire invalide.");
  const lignes = await operation(tx, organizationId, id);
  if (lignes.some((m) => m.annuleLe)) throw new Error(`${lignes[0].piece} est annulé : il ne se modifie plus.`);
  const motif = c.motif?.trim() || lignes[0].motif || null;
  await contrepasser(tx, organizationId, lignes, "rectifié", userId);
  const piece = `${lignes[0].piece}-M`;
  if (lignes[0].type === "transfert") {
    const sortie = lignes.find((m) => m.quantite < 0) ?? lignes[0];
    await transfererDans(tx, organizationId, { depotSourceId: sortie.depotId, depotDestinationId: sortie.depotContrepartieId!, articleId: sortie.articleId, quantite: c.quantite, piece, motif }, userId);
  } else {
    const m = lignes[0];
    const entree = m.quantite > 0;
    await enregistrerMouvementDans(
      tx,
      organizationId,
      { depotId: m.depotId, articleId: m.articleId, type: m.type, quantite: entree ? c.quantite : -c.quantite, coutUnitaire: entree ? (c.coutUnitaire ?? m.coutUnitaire) : null, piece, motif },
      userId,
    );
  }
  await journaliser(tx, organizationId, userId, "stock.mouvement.modifier", id, lignes.map(resume), { quantite: c.quantite, coutUnitaire: c.coutUnitaire ?? null, motif, piece });
  return { piece };
}

/**
 * Met un mouvement manuel à la corbeille : annulé d'abord s'il ne l'était
 * pas, puis la ligne et son contre-mouvement sortent ensemble du journal —
 * ils se compensent, le stock ne bouge pas.
 */
export async function supprimerMouvementDans(tx: Transaction, organizationId: string, id: string, userId: string): Promise<{ piece: string }> {
  const lignes = await operation(tx, organizationId, id);
  if (!lignes.some((m) => m.annuleLe)) await contrepasser(tx, organizationId, lignes, "supprimé", userId);
  const ids = lignes.map((m) => m.id);
  await tx
    .update(mouvementsStock)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(mouvementsStock.organizationId, organizationId),
        or(inArray(mouvementsStock.id, ids), and(eq(mouvementsStock.origineType, ORIGINE_ANNULATION), inArray(mouvementsStock.origineId, ids))),
      ),
    );
  await journaliser(tx, organizationId, userId, "stock.mouvement.supprimer", id, lignes.map(resume), { supprime: true });
  return { piece: lignes[0].piece };
}
