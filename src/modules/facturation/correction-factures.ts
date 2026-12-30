import "server-only";

import { and, asc, count, desc, eq, inArray, isNotNull, isNull, like, sql } from "drizzle-orm";

import { auditLogs } from "@/db/schema";
import { contrepasser, type Ecriture } from "@/lib/comptabilite/ecritures";
import { fmt } from "@/lib/format";
import { newId } from "@/lib/ids";
import { symboleCourt } from "@/lib/reglages";
import type { Transaction } from "@/lib/sequences";
import { enregistrerEcritureDans } from "@/modules/comptabilite/enregistrement";
import { lettrerPiecesSoldees } from "@/modules/comptabilite/lettrage-auto";
import { ecritures, lignesEcriture } from "@/modules/comptabilite/schema";
import { refuserSiCertifiee } from "@/modules/fne/service";
import { enregistrerMouvementDans } from "@/modules/stock/creation";
import { mouvementsStock } from "@/modules/stock/schema";
import { comptesTresorerie } from "@/modules/tresorerie/schema";

import { annulerFactureDans, avoirsPartielsDe, client, emettreDans, encaisserDans, enregistrerBrouillonDans, lirePiece, type BrouillonDemande } from "./creation";
import { recalculerAvoirsDans } from "./avoirs-partiels";
import { piecesCommerciales, reglementsPiece, type MoyenReglementPiece } from "./schema";

/**
 * Corriger une facture client émise.
 *
 * Une facture émise ne se réécrit jamais — la DGI veut la suite des numéros
 * intacte : elle s'annule par un avoir. Ses règlements, eux, sont
 * contrepassés, datés du jour : l'argent ressort de la trésorerie, comme un
 * remboursement. « Modifier » = annuler par avoir puis émettre une facture
 * rectificative sous le numéro suivant, où les règlements sont reportés.
 * « Supprimer » met la facture et son avoir à la corbeille, numéros gardés.
 */

export interface ActeurFactureClient {
  userId: string;
  /** Droit « commercial.piece.annuler » : annule par avoir une facture non réglée. */
  annule: boolean;
  /** Droit « commercial.facture.administrer » : rectifie, annule même réglée, supprime. */
  administre: boolean;
}

const aujourdhui = () => new Date().toISOString().slice(0, 10);

async function lireEcriture(tx: Transaction, organizationId: string, numero: string, pieceId: string): Promise<Ecriture> {
  const [e] = await tx
    .select({ id: ecritures.id, journal: ecritures.journal, date: ecritures.dateEcriture, piece: ecritures.pieceNumero, libelle: ecritures.libelle })
    .from(ecritures)
    .where(and(eq(ecritures.organizationId, organizationId), eq(ecritures.numero, numero), eq(ecritures.pieceId, pieceId)));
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

async function journaliser(tx: Transaction, organizationId: string, userId: string, action: string, id: string, avant: unknown, apres: unknown) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "piece_commerciale", entityId: id, before: avant, after: apres });
}

async function reglementsActifs(tx: Transaction, pieceId: string) {
  return tx
    .select()
    .from(reglementsPiece)
    .where(and(eq(reglementsPiece.pieceId, pieceId), isNull(reglementsPiece.deletedAt), isNull(reglementsPiece.annuleLe)))
    .orderBy(desc(reglementsPiece.dateReglement), desc(reglementsPiece.createdAt));
}

interface ReglementRendu {
  numero: string;
  montant: number;
  moyen: MoyenReglementPiece;
  /** Compte de trésorerie qui avait reçu l'argent (débit de l'écriture d'origine). */
  compte: string | null;
}

/**
 * Contrepasse chaque règlement, du plus récent au plus ancien, daté du jour :
 * l'argent ressort du compte qui l'avait reçu, le 411 se rouvre d'autant.
 */
async function rembourser(tx: Transaction, organizationId: string, userId: string, factureId: string, numeroFacture: string, raison: string): Promise<ReglementRendu[]> {
  const regs = await reglementsActifs(tx, factureId);
  const [deja] = await tx
    .select({ n: count() })
    .from(ecritures)
    .where(and(eq(ecritures.organizationId, organizationId), eq(ecritures.pieceId, factureId), sql`${ecritures.pieceNumero} like ${`${numeroFacture}-R%`}`));
  let rang = Number(deja?.n ?? 0);
  const rendus: ReglementRendu[] = [];
  for (const r of regs) {
    if (!r.ecritureNumero) throw new Error(`Le règlement ${r.numero} n'a pas d'écriture : corrigez-le en comptabilité.`);
    const origine = await lireEcriture(tx, organizationId, r.ecritureNumero, factureId);
    const date = aujourdhui();
    await enregistrerEcritureDans(tx, contrepasser(origine, `${numeroFacture}-R${++rang}`, `${numeroFacture} ${raison} — annulation du règlement ${r.numero}`, date), {
      organizationId,
      userId,
      origine: "reglement",
      pieceId: factureId,
      exercice: date.slice(0, 4),
      dateIso: date,
    });
    await tx.update(reglementsPiece).set({ annuleLe: new Date(), updatedAt: new Date(), version: sql`${reglementsPiece.version} + 1` }).where(eq(reglementsPiece.id, r.id));
    rendus.push({ numero: r.numero, montant: r.montant, moyen: r.moyen, compte: origine.lignes.find((l) => l.debit > 0)?.compte ?? null });
  }
  return rendus;
}

const resume = (p: { numero: string | null; statut: string; totalTtc: number; datePiece: string; clientNom: string }) => ({
  numero: p.numero,
  statut: p.statut,
  totalTtc: p.totalTtc,
  datePiece: p.datePiece,
  client: p.clientNom,
});

async function factureEmise(tx: Transaction, organizationId: string, id: string) {
  const lu = await lirePiece(tx, organizationId, id);
  if (lu.piece.nature !== "facture") throw new Error("Seule une facture se corrige ainsi.");
  return lu;
}

/**
 * Annule une facture par avoir, motif obligatoire. Qui annule les factures
 * le fait tant qu'aucun règlement n'est reçu ; qui administre, même réglée :
 * ses règlements sont alors contrepassés d'abord.
 */
export async function annulerFactureClientDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  motif: string,
  acteur: ActeurFactureClient,
): Promise<{ numero: string; avoir: string; rembourse: number }> {
  if (motif.trim().length < 3) throw new Error("Indiquez le motif de l'annulation.");
  const { piece } = await factureEmise(tx, organizationId, id);
  if (piece.statut !== "emise") throw new Error(piece.statut === "annulee" ? `${piece.numero} est déjà annulée.` : "Seule une facture émise s'annule par avoir.");
  const regs = await reglementsActifs(tx, id);
  if (!acteur.administre && !(acteur.annule && regs.length === 0)) {
    throw new Error(regs.length > 0 ? `${piece.numero} a reçu des règlements : seul qui administre les factures l'annule.` : "Droit insuffisant pour annuler cette facture.");
  }
  const rendus = await rembourser(tx, organizationId, acteur.userId, id, piece.numero!, "annulée");
  const { avoir } = await annulerFactureDans(tx, organizationId, id, motif.trim().slice(0, 300), acteur.userId);
  const rembourse = rendus.reduce((s, r) => s + r.montant, 0);
  await journaliser(tx, organizationId, acteur.userId, "facture.annuler", id, resume(piece), { avoir, motif: motif.trim(), rembourse });
  return { numero: piece.numero!, avoir, rembourse };
}

/**
 * Rectifie une facture émise : avoir sur l'ancienne, nouvelle facture émise
 * sous le numéro suivant (`remplace_id`), règlements reportés sur elle,
 * datés du jour, sur le compte qui les avait reçus. Même client ; le
 * nouveau total ne descend pas sous l'encaissé.
 */
export async function corrigerFactureDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  demande: Omit<BrouillonDemande, "id" | "nature">,
  acteur: ActeurFactureClient,
): Promise<{ ancienne: string; avoir: string; nouvelle: string; nouvelleId: string; reportes: number }> {
  if (!acteur.administre) throw new Error("Seul qui administre les factures clients les rectifie.");
  const { piece } = await factureEmise(tx, organizationId, id);
  if (piece.statut !== "emise") throw new Error(`${piece.numero} n'est plus une facture émise : elle ne se rectifie pas.`);
  if (piece.situationId) throw new Error(`${piece.numero} facture une situation de travaux : annulez-la, corrigez la situation, puis refacturez-la.`);
  if (demande.clientId !== piece.clientId) throw new Error("Une facture rectificative reste adressée au même client.");

  // La nouvelle facture d'abord en brouillon : son total se contrôle avant de rien défaire.
  const { id: nouvelleId } = await enregistrerBrouillonDans(tx, organizationId, { ...demande, nature: "facture" }, acteur.userId);
  const [brouillon] = await tx.select({ totalTtc: piecesCommerciales.totalTtc }).from(piecesCommerciales).where(eq(piecesCommerciales.id, nouvelleId));
  const encaisse = (await reglementsActifs(tx, id)).reduce((s, r) => s + r.montant, 0);
  if (brouillon.totalTtc < encaisse) throw new Error(`${fmt(encaisse)} ${symboleCourt()} sont déjà encaissés : la facture rectifiée ne descend pas en dessous.`);

  const rendus = await rembourser(tx, organizationId, acteur.userId, id, piece.numero!, "rectifiée");
  const { avoir } = await annulerFactureDans(tx, organizationId, id, "Facture rectifiée", acteur.userId);
  await tx.update(piecesCommerciales).set({ remplaceId: id }).where(eq(piecesCommerciales.id, nouvelleId));
  const { numero: nouvelle } = await emettreDans(tx, organizationId, nouvelleId, acteur.userId);
  // Le motif de l'ancienne nomme sa remplaçante.
  await tx
    .update(piecesCommerciales)
    .set({ motifAnnulation: `Facture rectifiée par ${nouvelle} (avoir ${avoir})` })
    .where(eq(piecesCommerciales.id, id));

  const date = aujourdhui();
  for (const r of [...rendus].reverse()) {
    const [compte] = r.compte
      ? await tx
          .select({ id: comptesTresorerie.id })
          .from(comptesTresorerie)
          .where(and(eq(comptesTresorerie.organizationId, organizationId), eq(comptesTresorerie.compte, r.compte), eq(comptesTresorerie.actif, true), isNull(comptesTresorerie.deletedAt)))
          .limit(1)
      : [];
    await encaisserDans(tx, organizationId, { pieceId: nouvelleId, montant: r.montant, moyen: r.moyen, date, reference: `Report de ${r.numero}`, compteTresorerieId: compte?.id ?? null }, acteur.userId);
  }
  await journaliser(tx, organizationId, acteur.userId, "facture.rectifier", id, resume(piece), { avoir, nouvelle, reportes: rendus.length });
  return { ancienne: piece.numero!, avoir, nouvelle, nouvelleId, reportes: rendus.length };
}

/**
 * Met une facture à la corbeille avec ses avoirs, réservé à qui administre.
 * Émise, elle est d'abord annulée (règlements contrepassés, avoir). Les
 * numéros ne sont jamais réattribués ; le journal d'audit garde la trace.
 */
export async function supprimerFactureClientDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  acteur: ActeurFactureClient,
): Promise<{ numero: string; avoir: string | null }> {
  if (!acteur.administre) throw new Error("Seul qui administre les factures clients les supprime.");
  const { piece } = await factureEmise(tx, organizationId, id);
  if (piece.statut === "brouillon") throw new Error("Un brouillon se supprime par « Supprimer » du brouillon.");
  await refuserSiCertifiee(tx, organizationId, id, "Cette facture est connue de la DGI (FNE) : elle ne se supprime pas. Annulez-la par un avoir, puis certifiez l'avoir.");
  const avoir = piece.statut === "emise" ? (await annulerFactureClientDans(tx, organizationId, id, "Facture supprimée", acteur)).avoir : null;
  const maintenant = new Date();
  await tx
    .update(piecesCommerciales)
    .set({ deletedAt: maintenant, updatedAt: maintenant, version: sql`${piecesCommerciales.version} + 1` })
    .where(and(eq(piecesCommerciales.organizationId, organizationId), eq(piecesCommerciales.nature, "avoir"), eq(piecesCommerciales.origineId, id), isNull(piecesCommerciales.deletedAt)));
  await tx
    .update(piecesCommerciales)
    .set({ deletedAt: maintenant, updatedAt: maintenant, version: sql`${piecesCommerciales.version} + 1` })
    .where(eq(piecesCommerciales.id, id));
  await journaliser(tx, organizationId, acteur.userId, "facture.supprimer", id, resume(piece), { numero: piece.numero, supprimee: true, avoir });
  return { numero: piece.numero!, avoir };
}

// ------------------------------------------------------------------- devis

export interface ActeurDevis {
  userId: string;
  /** Droit « commercial.piece.gerer » : annule un devis envoyé, pas encore accepté. */
  gere: boolean;
  /** Droit « commercial.devis.administrer » : modifie, annule, supprime tout devis non facturé. */
  administre: boolean;
}

async function devisEmis(tx: Transaction, organizationId: string, id: string) {
  const lu = await lirePiece(tx, organizationId, id);
  if (lu.piece.nature !== "devis") throw new Error("Cette pièce n'est pas un devis.");
  if (lu.piece.statut === "brouillon") throw new Error("Un brouillon se modifie et se supprime directement.");
  if (lu.piece.statut === "convertie") throw new Error(`${lu.piece.numero} est déjà facturé : corrigez la facture.`);
  return lu;
}

/**
 * Annule un devis, motif obligatoire. Rien en comptabilité : le devis garde
 * son numéro, reste visible, barré, et ne se convertit plus.
 */
export async function annulerDevisDans(tx: Transaction, organizationId: string, id: string, motif: string, acteur: ActeurDevis): Promise<{ numero: string }> {
  if (motif.trim().length < 3) throw new Error("Indiquez le motif de l'annulation.");
  const { piece } = await devisEmis(tx, organizationId, id);
  if (piece.statut === "annulee") throw new Error(`${piece.numero} est déjà annulé.`);
  if (!acteur.administre && !(acteur.gere && piece.statut === "emise")) {
    throw new Error("Un devis accepté ou refusé ne s'annule que par qui administre les devis.");
  }
  await tx
    .update(piecesCommerciales)
    .set({ statut: "annulee", motifAnnulation: motif.trim().slice(0, 300), updatedAt: new Date(), version: sql`${piecesCommerciales.version} + 1` })
    .where(eq(piecesCommerciales.id, id));
  await journaliser(tx, organizationId, acteur.userId, "devis.annuler", id, resume(piece), { statut: "annulee", motif: motif.trim() });
  return { numero: piece.numero! };
}

/**
 * Modifie un devis envoyé, accepté ou refusé : il a été montré au client, il
 * ne se réécrit pas. Une nouvelle version est émise sous le numéro suivant
 * (`remplace_id`) et l'ancienne passe annulée, son motif nommant la nouvelle.
 */
export async function modifierDevisDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  demande: Omit<BrouillonDemande, "id" | "nature">,
  acteur: ActeurDevis,
): Promise<{ ancien: string; nouveau: string; nouveauId: string }> {
  if (!acteur.administre) throw new Error("Seul qui administre les devis les modifie une fois envoyés.");
  const { piece } = await devisEmis(tx, organizationId, id);
  if (piece.statut === "annulee") throw new Error(`${piece.numero} est annulé : il ne se modifie plus.`);
  const { id: nouveauId } = await enregistrerBrouillonDans(tx, organizationId, { ...demande, nature: "devis" }, acteur.userId);
  await tx.update(piecesCommerciales).set({ remplaceId: id }).where(eq(piecesCommerciales.id, nouveauId));
  const { numero: nouveau } = await emettreDans(tx, organizationId, nouveauId, acteur.userId);
  await tx
    .update(piecesCommerciales)
    .set({ statut: "annulee", motifAnnulation: `Remplacé par ${nouveau}`, updatedAt: new Date(), version: sql`${piecesCommerciales.version} + 1` })
    .where(eq(piecesCommerciales.id, id));
  await journaliser(tx, organizationId, acteur.userId, "devis.modifier", id, resume(piece), { nouveau });
  return { ancien: piece.numero!, nouveau, nouveauId };
}

/** Met un devis non facturé à la corbeille, réservé à qui administre. Le numéro n'est jamais réattribué. */
export async function supprimerDevisDans(tx: Transaction, organizationId: string, id: string, acteur: ActeurDevis): Promise<{ numero: string }> {
  if (!acteur.administre) throw new Error("Seul qui administre les devis les supprime.");
  const { piece } = await devisEmis(tx, organizationId, id);
  await tx
    .update(piecesCommerciales)
    .set({ deletedAt: new Date(), updatedAt: new Date(), version: sql`${piecesCommerciales.version} + 1` })
    .where(eq(piecesCommerciales.id, id));
  await journaliser(tx, organizationId, acteur.userId, "devis.supprimer", id, resume(piece), { numero: piece.numero, supprime: true });
  return { numero: piece.numero! };
}

// ------------------------------------------------------------------- avoirs

export interface ActeurAvoir {
  userId: string;
  /** Droit « commercial.avoir.administrer ». */
  administre: boolean;
}

/**
 * Annule un avoir, motif obligatoire : son écriture est contrepassée et son
 * retour en stock défait, datés du jour ; la facture qu'il annulait redevient
 * émise, à encaisser. Les règlements contrepassés à l'annulation de la
 * facture ne reviennent pas d'eux-mêmes : ils se ressaisissent. Refusé si
 * la facture a déjà été remplacée par une rectificative. Un avoir partiel
 * rend simplement à la facture, restée émise, le montant qu'il en déduisait.
 */
export async function annulerAvoirDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  motif: string,
  acteur: ActeurAvoir,
): Promise<{ numero: string; facture: string | null }> {
  if (!acteur.administre) throw new Error("Seul qui administre les avoirs les annule.");
  if (motif.trim().length < 3) throw new Error("Indiquez le motif de l'annulation.");
  const { piece: avoir } = await lirePiece(tx, organizationId, id);
  if (avoir.nature !== "avoir") throw new Error("Cette pièce n'est pas un avoir.");
  if (avoir.statut !== "emise") throw new Error(`${avoir.numero ?? "Cet avoir"} n'est pas un avoir émis.`);
  await refuserSiCertifiee(tx, organizationId, id, "Cet avoir est connu de la DGI (FNE) : il ne s'annule pas. Émettez une nouvelle facture.");

  let facture: Awaited<ReturnType<typeof lirePiece>>["piece"] | null = null;
  if (avoir.origineId) {
    const [f] = await tx
      .select()
      .from(piecesCommerciales)
      .where(and(eq(piecesCommerciales.id, avoir.origineId), eq(piecesCommerciales.organizationId, organizationId)))
      .for("update");
    if (f && !f.deletedAt) {
      const [remplacante] = await tx
        .select({ numero: piecesCommerciales.numero })
        .from(piecesCommerciales)
        .where(and(eq(piecesCommerciales.remplaceId, f.id), isNull(piecesCommerciales.deletedAt)));
      if (remplacante) throw new Error(`${f.numero} a été remplacée par ${remplacante.numero} : son avoir ne s'annule plus. Corrigez ${remplacante.numero}.`);
      if (f.situationId) throw new Error(`${f.numero} facturait une situation de travaux : refacturez la situation plutôt que d'annuler son avoir.`);
      facture = f;
    }
  }

  // Écriture de l'avoir contrepassée, datée du jour.
  const date = aujourdhui();
  if (avoir.ecritureNumero) {
    const origine = await lireEcriture(tx, organizationId, avoir.ecritureNumero, id);
    await enregistrerEcritureDans(tx, contrepasser(origine, `${avoir.numero}-A`, `Annulation de l'avoir ${avoir.numero} — ${motif.trim()}`, date), {
      organizationId,
      userId: acteur.userId,
      origine: "avoir",
      pieceId: id,
      exercice: date.slice(0, 4),
      dateIso: date,
    });
  }
  // La marchandise reprise ressort du stock.
  const repris = await tx
    .select()
    .from(mouvementsStock)
    .where(and(eq(mouvementsStock.organizationId, organizationId), eq(mouvementsStock.origineId, id), isNull(mouvementsStock.deletedAt)));
  for (const m of repris) {
    await enregistrerMouvementDans(
      tx,
      organizationId,
      { depotId: m.depotId, articleId: m.articleId, type: "vente", quantite: -m.quantite, piece: `${avoir.numero}-A`, origineType: "avoir", origineId: id },
      acteur.userId,
    );
  }

  // Facture et avoir avaient été lettrés ensemble au 411 : on défait ce lettrage,
  // puis l'avoir se lettre avec sa contre-passation et la facture redevient ouverte.
  const fiche = await client(tx, organizationId, avoir.clientId);
  // Facture encore émise : l'avoir était partiel, d'autres peuvent rester en vigueur.
  const partiel = facture?.statut === "emise";
  const autres = facture && partiel ? (await avoirsPartielsDe(tx, organizationId, facture.id)).map((a) => a.id).filter((a) => a !== id) : [];
  const pieces = facture ? [id, facture.id, ...autres] : [id];
  if (fiche.compte) {
    const codes = await tx
      .selectDistinct({ code: lignesEcriture.lettrage })
      .from(lignesEcriture)
      .innerJoin(ecritures, eq(ecritures.id, lignesEcriture.ecritureId))
      .where(and(eq(lignesEcriture.organizationId, organizationId), inArray(ecritures.pieceId, pieces), like(lignesEcriture.compte, "411%"), isNotNull(lignesEcriture.lettrage)));
    const liste = codes.map((c) => c.code).filter((c): c is string => c !== null);
    if (liste.length > 0) {
      await tx.update(lignesEcriture).set({ lettrage: null }).where(and(eq(lignesEcriture.organizationId, organizationId), inArray(lignesEcriture.lettrage, liste)));
    }
    await lettrerPiecesSoldees(tx, organizationId, [id], fiche.compte);
    if (facture) await lettrerPiecesSoldees(tx, organizationId, [facture.id, ...autres], fiche.compte);
  }

  await tx
    .update(piecesCommerciales)
    .set({ statut: "annulee", motifAnnulation: motif.trim().slice(0, 300), updatedAt: new Date(), version: sql`${piecesCommerciales.version} + 1` })
    .where(eq(piecesCommerciales.id, id));
  if (facture && partiel) await recalculerAvoirsDans(tx, organizationId, facture.id);
  if (facture && facture.statut === "annulee") {
    await tx
      .update(piecesCommerciales)
      .set({ statut: "emise", motifAnnulation: null, updatedAt: new Date(), version: sql`${piecesCommerciales.version} + 1` })
      .where(eq(piecesCommerciales.id, facture.id));
  }
  await journaliser(tx, organizationId, acteur.userId, "avoir.annuler", id, resume(avoir), { motif: motif.trim(), factureRetablie: facture?.numero ?? null });
  return { numero: avoir.numero!, facture: facture?.numero ?? null };
}

/**
 * Met un avoir à la corbeille, réservé à qui administre. Émis, il est
 * d'abord annulé (sa facture redevient émise). Le numéro n'est jamais
 * réattribué.
 */
export async function supprimerAvoirDans(tx: Transaction, organizationId: string, id: string, acteur: ActeurAvoir): Promise<{ numero: string; facture: string | null }> {
  if (!acteur.administre) throw new Error("Seul qui administre les avoirs les supprime.");
  const { piece } = await lirePiece(tx, organizationId, id);
  if (piece.nature !== "avoir" || piece.statut === "brouillon") throw new Error("Cette pièce n'est pas un avoir émis.");
  await refuserSiCertifiee(tx, organizationId, id, "Cet avoir est connu de la DGI (FNE) : il ne se supprime pas. Émettez une nouvelle facture.");
  const facture = piece.statut === "emise" ? (await annulerAvoirDans(tx, organizationId, id, "Avoir supprimé", acteur)).facture : null;
  await tx
    .update(piecesCommerciales)
    .set({ deletedAt: new Date(), updatedAt: new Date(), version: sql`${piecesCommerciales.version} + 1` })
    .where(eq(piecesCommerciales.id, id));
  await journaliser(tx, organizationId, acteur.userId, "avoir.supprimer", id, resume(piece), { numero: piece.numero, supprime: true });
  return { numero: piece.numero!, facture };
}
