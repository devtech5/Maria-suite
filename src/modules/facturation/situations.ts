import "server-only";

import { and, eq, isNull, ne, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { COMPTES, ecritureDeductionsSituation } from "@/lib/comptabilite/ecritures";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";
import { enregistrerEcritureDans } from "@/modules/comptabilite/enregistrement";
import { projets } from "@/modules/projets/schema";
import { factureDeSituation, lireCumul, type ConditionsSituation, type Decompte } from "@/modules/projets/situations-regles";
import { situationsTravaux } from "@/modules/projets/situations-schema";

import { echeanceDe, montantHtLigne, totaliserPiece } from "./calcul";
import { client, emettreDans } from "./creation";
import { lignesPiece, piecesCommerciales } from "./schema";

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** La facture vivante (brouillon ou émise) d'une situation, s'il y en a une. */
export async function factureDeLaSituation(tx: Transaction, organizationId: string, situationId: string) {
  const [f] = await tx
    .select({ id: piecesCommerciales.id, numero: piecesCommerciales.numero, statut: piecesCommerciales.statut })
    .from(piecesCommerciales)
    .where(
      and(
        eq(piecesCommerciales.organizationId, organizationId),
        eq(piecesCommerciales.situationId, situationId),
        ne(piecesCommerciales.statut, "annulee"),
        isNull(piecesCommerciales.deletedAt),
      ),
    );
  return f ?? null;
}

/**
 * Facture une situation de travaux, émise aussitôt : une ligne « Travaux
 * exécutés » au HT de la période (compte 705), la TVA du marché, puis la
 * retenue de garantie et le remboursement de l'avance de la période en
 * déduction. Écritures : la facture (411 / 705 / 4431), puis les déductions
 * (4117 et 4191 / 411). Le client ne reste devoir que le net à payer.
 *
 * Pas de brouillon : la situation, numérotée et figée, EST le document que
 * le maître d'ouvrage a validé ; une facture retouchée à la main s'en
 * écarterait. Pour corriger, on annule la facture, puis la situation.
 */
export async function facturerSituationDans(
  tx: Transaction,
  organizationId: string,
  situationId: string,
  userId: string,
  datePiece: string,
): Promise<{ id: string; numero: string; netAPayer: number }> {
  if (!DATE_ISO.test(datePiece)) throw new Error("Indiquez la date de la facture.");
  const [s] = await tx
    .select({ s: situationsTravaux, clientId: projets.clientId, projetCode: projets.code })
    .from(situationsTravaux)
    .innerJoin(projets, eq(projets.id, situationsTravaux.projetId))
    .where(and(eq(situationsTravaux.id, situationId), eq(situationsTravaux.organizationId, organizationId), isNull(situationsTravaux.deletedAt)))
    .for("update", { of: situationsTravaux });
  if (!s) throw new Error("Situation introuvable.");
  if (s.s.annuleeLe) throw new Error("Cette situation est annulée : elle ne se facture pas.");
  const deja = await factureDeLaSituation(tx, organizationId, situationId);
  if (deja) throw new Error(`Cette situation est déjà facturée${deja.numero ? ` : ${deja.numero}` : ""}.`);
  if (!s.clientId) throw new Error(`Le projet ${s.projetCode} n'a pas de client : désignez le maître d'ouvrage sur la fiche du projet.`);
  const fiche = await client(tx, organizationId, s.clientId);
  if (!fiche.compte) throw new Error(`Le client « ${fiche.nom} » n'a pas de compte client (411).`);

  const d = s.s.decompte as Partial<Decompte>;
  const decompte: Decompte = {
    cumul: lireCumul(d.cumul),
    precedent: lireCumul(d.precedent),
    periode: lireCumul(d.periode),
    avancementBp: Number(d.avancementBp ?? 0),
    avanceRestante: Number(d.avanceRestante ?? 0),
  };
  const f = factureDeSituation({
    numero: s.s.numero,
    rang: s.s.rang,
    arreteeAu: String(s.s.arreteeAu).slice(0, 10),
    decompte,
    conditions: s.s.conditions as ConditionsSituation,
  });
  const ligne = {
    designation: f.designation,
    quantite: 1000,
    prixUnitaireHt: f.montantHt,
    remise: 0,
    tauxTva: f.tauxTvaBp,
    compteVente: COMPTES.travauxFactures.numero,
  };
  const totaux = totaliserPiece([ligne]);
  if (f.retenue + f.avance > totaux.totalTtc) {
    throw new Error("La retenue et le remboursement de l'avance dépassent le TTC de cette situation : vérifiez les conditions du marché.");
  }

  const id = newId();
  await tx.insert(piecesCommerciales).values({
    id,
    organizationId,
    nature: "facture",
    clientId: fiche.id,
    clientNom: fiche.nom,
    projetId: s.s.projetId,
    situationId,
    datePiece,
    echeance: echeanceDe(datePiece, fiche.delai),
    notes: `Situation de travaux n° ${s.s.rang} — ${s.s.numero}`,
    totalHt: totaux.totalHt,
    totalTva: totaux.totalTva,
    totalTtc: totaux.totalTtc,
    retenueGarantie: f.retenue,
    avanceImputee: f.avance,
    userId,
  });
  await tx.insert(lignesPiece).values({
    id: newId(),
    organizationId,
    pieceId: id,
    ordre: 0,
    articleId: null,
    designation: ligne.designation,
    quantite: ligne.quantite,
    unite: "piece",
    prixUnitaireHt: ligne.prixUnitaireHt,
    remise: 0,
    montantHt: montantHtLigne(ligne),
    tauxTva: ligne.tauxTva,
    compteVente: ligne.compteVente,
  });

  const { numero } = await emettreDans(tx, organizationId, id, userId);
  if (f.retenue + f.avance > 0) {
    await enregistrerEcritureDans(
      tx,
      ecritureDeductionsSituation({ numero, date: datePiece, client: fiche.nom, compteAuxiliaire: fiche.compte, retenue: f.retenue, avance: f.avance }),
      { organizationId, userId, origine: "facture", pieceId: id, exercice: datePiece.slice(0, 4), dateIso: datePiece },
    );
  }
  await tx.insert(auditLogs).values({
    id: newId(),
    organizationId,
    userId,
    action: "facture.situation",
    entityType: "piece_commerciale",
    entityId: id,
    after: { numero, situation: s.s.numero, totalTtc: totaux.totalTtc, retenue: f.retenue, avance: f.avance },
  });
  return { id, numero, netAPayer: totaux.totalTtc - f.retenue - f.avance };
}

/** Factures des situations d'un projet, par situation : numéro, net, encaissé. */
export async function facturesDesSituations(
  organizationId: string,
  projetId: string,
): Promise<Map<string, { id: string; numero: string | null; netAPayer: number; regle: number }>> {
  const lignes = await db.execute<{ situation_id: string; id: string; numero: string | null; net_a_payer: string; regle: string }>(sql`
    select p.situation_id, p.id, p.numero, p.net_a_payer,
           (select coalesce(sum(r.montant), 0) from reglements_piece r
             where r.piece_id = p.id and r.deleted_at is null and r.annule_le is null) as regle
    from pieces_commerciales p
    where p.organization_id = ${organizationId} and p.projet_id = ${projetId}
      and p.situation_id is not null and p.statut <> 'annulee' and p.deleted_at is null
  `);
  return new Map(lignes.map((l) => [l.situation_id, { id: l.id, numero: l.numero, netAPayer: Number(l.net_a_payer), regle: Number(l.regle) }]));
}
