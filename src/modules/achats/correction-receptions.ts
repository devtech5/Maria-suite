import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";

import { auditLogs } from "@/db/schema";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";
import { articles } from "@/modules/catalogue/schema";
import { enregistrerMouvementDans } from "@/modules/stock/creation";

import { refusQuantitesReception, statutApresReception } from "./calcul";
import { lignesSuivies } from "./creation";
import { commandesAchat, facturesFournisseur, lignesFactureFournisseur, lignesReceptionAchat, receptionsAchat } from "./schema";

/**
 * Corriger une réception après coup : quantités, date, bordereau, notes ;
 * l'annuler ; la supprimer. Le stock ne se réécrit jamais : chaque écart
 * passe par un mouvement de correction daté du jour, rattaché à la
 * réception. Le reçu de la commande et son statut suivent. Ce qui est déjà
 * facturé ne se « dé-reçoit » pas : on corrige d'abord la facture.
 */

export interface CorrectionReception {
  date: string;
  bordereau?: string | null;
  notes?: string | null;
  /** Nouvelle quantité reçue par ligne de commande, en millièmes (0 : rien). */
  quantites: Record<string, number>;
}

type Reception = typeof receptionsAchat.$inferSelect;

async function receptionVerrouillee(tx: Transaction, organizationId: string, id: string): Promise<Reception> {
  const [r] = await tx
    .select()
    .from(receptionsAchat)
    .where(and(eq(receptionsAchat.id, id), eq(receptionsAchat.organizationId, organizationId), isNull(receptionsAchat.deletedAt)))
    .for("update");
  if (!r) throw new Error("Réception introuvable.");
  return r;
}

async function journaliser(tx: Transaction, organizationId: string, userId: string, action: string, id: string, avant: unknown, apres: unknown) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "reception_achat", entityId: id, before: avant, after: apres });
}

/** Quantités facturées (factures comptabilisées) par ligne de commande. */
async function factureesParLigne(tx: Transaction, organizationId: string, commandeId: string): Promise<Map<string, number>> {
  const lignes = await tx
    .select({ ligne: lignesFactureFournisseur.ligneCommandeId, total: sql<string>`sum(${lignesFactureFournisseur.quantite})` })
    .from(lignesFactureFournisseur)
    .innerJoin(facturesFournisseur, eq(facturesFournisseur.id, lignesFactureFournisseur.factureId))
    .where(
      and(
        eq(facturesFournisseur.organizationId, organizationId),
        eq(facturesFournisseur.commandeId, commandeId),
        eq(facturesFournisseur.statut, "comptabilisee"),
        isNull(facturesFournisseur.deletedAt),
      ),
    )
    .groupBy(lignesFactureFournisseur.ligneCommandeId);
  return new Map(lignes.filter((l) => l.ligne !== null).map((l) => [l.ligne as string, Number(l.total)]));
}

/**
 * Applique à la réception les nouvelles quantités : un mouvement de stock par
 * écart (entrée si on a reçu plus, sortie si moins), daté du jour, puis les
 * lignes réécrites et le statut de la commande recalculé.
 */
async function appliquer(tx: Transaction, organizationId: string, r: Reception, nouvelles: Record<string, number>, userId: string, motif: string): Promise<void> {
  const [commande] = await tx.select().from(commandesAchat).where(eq(commandesAchat.id, r.commandeId)).for("update");
  const suivies = await lignesSuivies(tx, organizationId, r.commandeId);
  const actuelles = await tx
    .select()
    .from(lignesReceptionAchat)
    .where(and(eq(lignesReceptionAchat.receptionId, r.id), isNull(lignesReceptionAchat.deletedAt)));
  const avant = new Map(actuelles.map((l) => [l.ligneCommandeId, l.quantite]));
  const recuAilleurs = new Map(suivies.map((l) => [l.id, l.recue - (r.annuleLe ? 0 : (avant.get(l.id) ?? 0))]));
  const refus = refusQuantitesReception(
    suivies.map((l) => ({ id: l.id, designation: l.designation, commandee: l.quantite, recueAilleurs: recuAilleurs.get(l.id) ?? 0 })),
    nouvelles,
    await factureesParLigne(tx, organizationId, r.commandeId),
  );
  if (refus) throw new Error(refus);

  for (const l of suivies) {
    const ecart = (nouvelles[l.id] ?? 0) - (avant.get(l.id) ?? 0);
    if (ecart === 0 || !l.articleId) continue;
    const [article] = await tx.select({ suiviStock: articles.suiviStock }).from(articles).where(eq(articles.id, l.articleId));
    if (!article?.suiviStock) continue;
    await enregistrerMouvementDans(
      tx,
      organizationId,
      {
        depotId: r.depotId,
        articleId: l.articleId,
        type: "reception",
        quantite: ecart,
        coutUnitaire: l.prixUnitaireHt,
        piece: `${r.numero}-C`,
        origineType: "reception_achat",
        origineId: r.id,
        motif: `${r.numero} ${motif} — commande ${commande.numero}`,
      },
      userId,
    );
  }

  // Les lignes portent la quantité désormais reçue ; une ligne ramenée à zéro sort.
  await tx.update(lignesReceptionAchat).set({ deletedAt: new Date(), updatedAt: new Date() }).where(and(eq(lignesReceptionAchat.receptionId, r.id), isNull(lignesReceptionAchat.deletedAt)));
  const gardees = Object.entries(nouvelles).filter(([, q]) => q > 0);
  if (gardees.length > 0) {
    await tx.insert(lignesReceptionAchat).values(gardees.map(([ligneCommandeId, quantite]) => ({ id: newId(), organizationId, receptionId: r.id, ligneCommandeId, quantite, mouvementId: null })));
  }
}

/** Statut de la commande d'après ce qui est réellement reçu. */
async function recalculerCommande(tx: Transaction, organizationId: string, commandeId: string): Promise<void> {
  const [c] = await tx.select({ statut: commandesAchat.statut }).from(commandesAchat).where(eq(commandesAchat.id, commandeId));
  if (!c || c.statut === "annulee" || c.statut === "brouillon") return;
  const lignes = await lignesSuivies(tx, organizationId, commandeId);
  const statut = lignes.every((l) => l.recue === 0) ? "envoyee" : statutApresReception(lignes);
  await tx.update(commandesAchat).set({ statut, updatedAt: new Date(), version: sql`${commandesAchat.version} + 1` }).where(eq(commandesAchat.id, commandeId));
}

/**
 * Modifie une réception : quantités (le stock suit par mouvements de
 * correction datés du jour), date, bordereau, notes. Jamais au-delà du
 * commandé, jamais sous ce qui est déjà facturé.
 */
export async function modifierReceptionDans(tx: Transaction, organizationId: string, id: string, c: CorrectionReception, userId: string): Promise<{ numero: string }> {
  const r = await receptionVerrouillee(tx, organizationId, id);
  if (r.annuleLe) throw new Error(`${r.numero} est annulée : elle ne se modifie plus.`);
  if (!Object.values(c.quantites).some((q) => q > 0)) throw new Error("Une réception reçoit au moins une ligne. Pour tout défaire, annulez-la.");
  await appliquer(tx, organizationId, r, c.quantites, userId, "rectifiée");
  await tx
    .update(receptionsAchat)
    .set({ dateReception: c.date, bordereau: c.bordereau?.trim() || null, notes: c.notes?.trim() || null, updatedAt: new Date() })
    .where(eq(receptionsAchat.id, id));
  await recalculerCommande(tx, organizationId, r.commandeId);
  await journaliser(tx, organizationId, userId, "reception_achat.modifier", id, { numero: r.numero, date: r.dateReception, bordereau: r.bordereau }, { date: c.date, quantites: c.quantites });
  return { numero: r.numero };
}

/**
 * Annule une réception, motif obligatoire : la marchandise ressort du stock
 * par mouvements datés du jour, la commande retrouve son reste à recevoir.
 * La réception garde son numéro et reste visible, barrée.
 */
export async function annulerReceptionDans(tx: Transaction, organizationId: string, id: string, motif: string, userId: string): Promise<{ numero: string }> {
  if (motif.trim().length < 3) throw new Error("Indiquez le motif de l'annulation.");
  const r = await receptionVerrouillee(tx, organizationId, id);
  if (r.annuleLe) throw new Error(`${r.numero} est déjà annulée.`);
  const lignes = await tx.select().from(lignesReceptionAchat).where(and(eq(lignesReceptionAchat.receptionId, id), isNull(lignesReceptionAchat.deletedAt)));
  await appliquer(tx, organizationId, r, Object.fromEntries(lignes.map((l) => [l.ligneCommandeId, 0])), userId, "annulée");
  // Les lignes gardent la trace de ce qui avait été reçu : on les rétablit, la réception annulée ne compte plus.
  await tx.update(lignesReceptionAchat).set({ deletedAt: null }).where(and(eq(lignesReceptionAchat.receptionId, id), sql`${lignesReceptionAchat.id} in (${sql.join(lignes.map((l) => sql`${l.id}`), sql`, `)})`));
  await tx.update(receptionsAchat).set({ annuleLe: new Date(), motifAnnulation: motif.trim().slice(0, 300), updatedAt: new Date() }).where(eq(receptionsAchat.id, id));
  await recalculerCommande(tx, organizationId, r.commandeId);
  await journaliser(tx, organizationId, userId, "reception_achat.annuler", id, { numero: r.numero }, { motif: motif.trim() });
  return { numero: r.numero };
}

/** Met une réception à la corbeille ; annulée d'abord si elle ne l'était pas. Le numéro n'est jamais réattribué. */
export async function supprimerReceptionDans(tx: Transaction, organizationId: string, id: string, userId: string): Promise<{ numero: string }> {
  const r = await receptionVerrouillee(tx, organizationId, id);
  if (!r.annuleLe) await annulerReceptionDans(tx, organizationId, id, "Réception supprimée", userId);
  await tx.update(receptionsAchat).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(receptionsAchat.id, id));
  await journaliser(tx, organizationId, userId, "reception_achat.supprimer", id, { numero: r.numero }, { supprimee: true });
  return { numero: r.numero };
}
