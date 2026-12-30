import "server-only";

import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm";

import { auditLogs } from "@/db/schema";
import { contrepasser, type Ecriture } from "@/lib/comptabilite/ecritures";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";
import { enregistrerEcritureDans } from "@/modules/comptabilite/enregistrement";
import { lettrerPiecesSoldees } from "@/modules/comptabilite/lettrage-auto";
import { ecritures, lignesEcriture } from "@/modules/comptabilite/schema";
import { tiers } from "@/modules/tiers/schema";

import { ecritureFactureFournisseur, lignesFactureChangent, refusTotalFacture, type LigneAchat } from "./calcul";
import { facturesFournisseur, lignesFactureFournisseur, reglementsFournisseur } from "./schema";

/**
 * Corriger une facture fournisseur après coup.
 *
 * La facture a passé son écriture (6xx et TVA au débit, 401 au crédit),
 * chaque règlement la sienne : on ne les réécrit jamais, on les contrepasse,
 * datées du jour. Modifier les lignes contrepasse l'écriture de la facture et
 * en passe une nouvelle ; annuler contrepasse ses règlements puis la facture
 * — l'argent revient aux comptes qui l'avaient payé — et la laisse visible,
 * barrée ; supprimer la met à la corbeille, après les mêmes
 * contre-passations si elle n'était pas annulée.
 */

type Facture = typeof facturesFournisseur.$inferSelect;

export interface ActeurFacture {
  userId: string;
  /** Droit « achats.facture.saisir » : annule une facture non réglée. */
  saisit: boolean;
  /** Droit « achats.facture.administrer » : modifie, annule même réglée, supprime. */
  administre: boolean;
}

const aujourdhui = () => new Date().toISOString().slice(0, 10);

export async function factureVerrouillee(tx: Transaction, organizationId: string, id: string): Promise<Facture> {
  const [f] = await tx
    .select()
    .from(facturesFournisseur)
    .where(and(eq(facturesFournisseur.id, id), eq(facturesFournisseur.organizationId, organizationId), isNull(facturesFournisseur.deletedAt)))
    .for("update");
  if (!f) throw new Error("Facture introuvable.");
  return f;
}

export async function compteAuxiliaire(tx: Transaction, organizationId: string, fournisseurId: string): Promise<string> {
  const [t] = await tx.select({ compte: tiers.compteFournisseur }).from(tiers).where(and(eq(tiers.id, fournisseurId), eq(tiers.organizationId, organizationId)));
  if (!t?.compte) throw new Error("Le fournisseur n'a plus de compte 401.");
  return t.compte;
}

/** La part d'un avoir en vigueur est déjà contrepassée : la reprendre avec la facture la compterait deux fois. */
function refuserAvecAvoirs(f: Facture) {
  if (f.avoirs > 0) throw new Error(`${f.numero} porte un avoir du fournisseur : annulez-le d'abord.`);
}

/** Relit une écriture de la facture (ou de l'un de ses règlements) telle qu'elle a été passée. */
export async function lireEcriture(tx: Transaction, organizationId: string, numero: string, factureId: string): Promise<Ecriture> {
  const [e] = await tx
    .select({ id: ecritures.id, journal: ecritures.journal, date: ecritures.dateEcriture, piece: ecritures.pieceNumero, libelle: ecritures.libelle })
    .from(ecritures)
    .where(and(eq(ecritures.organizationId, organizationId), eq(ecritures.numero, numero), eq(ecritures.pieceId, factureId)));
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

/** Pièces des écritures de correction : FF-2026-00045-C1, -C2… à la suite de celles déjà passées. */
async function pieceSuivante(tx: Transaction, organizationId: string, f: Facture): Promise<() => string> {
  const [r] = await tx
    .select({ n: count() })
    .from(ecritures)
    .where(and(eq(ecritures.organizationId, organizationId), eq(ecritures.pieceId, f.id), sql`${ecritures.pieceNumero} like ${`${f.numero}-C%`}`));
  let rang = Number(r?.n ?? 0);
  return () => `${f.numero}-C${++rang}`;
}

export async function passer(tx: Transaction, organizationId: string, userId: string, factureId: string, ecriture: Ecriture): Promise<string> {
  return enregistrerEcritureDans(tx, ecriture, { organizationId, userId, origine: "achat", pieceId: factureId, exercice: ecriture.date.slice(0, 4), dateIso: ecriture.date });
}

export async function journaliser(tx: Transaction, organizationId: string, userId: string, action: string, id: string, avant: unknown, apres: unknown) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "facture_fournisseur", entityId: id, before: avant, after: apres });
}

export async function reglementsActifs(tx: Transaction, factureId: string) {
  return tx
    .select({ id: reglementsFournisseur.id, numero: reglementsFournisseur.numero, montant: reglementsFournisseur.montant, ecriture: reglementsFournisseur.ecriture })
    .from(reglementsFournisseur)
    .where(and(eq(reglementsFournisseur.factureId, factureId), isNull(reglementsFournisseur.deletedAt), isNull(reglementsFournisseur.annuleLe)))
    .orderBy(desc(reglementsFournisseur.dateReglement), desc(reglementsFournisseur.createdAt));
}

const resume = (f: Pick<Facture, "numero" | "referenceFournisseur" | "dateFacture" | "echeance" | "totalHt" | "totalTva" | "totalTtc" | "statut" | "ecriture" | "notes">) => ({
  numero: f.numero,
  reference: f.referenceFournisseur,
  dateFacture: f.dateFacture,
  echeance: f.echeance,
  totalHt: f.totalHt,
  totalTva: f.totalTva,
  totalTtc: f.totalTtc,
  statut: f.statut,
  ecriture: f.ecriture,
  notes: f.notes,
});

/**
 * Contrepasse chaque règlement, du plus récent au plus ancien, puis la
 * facture : l'argent revient aux comptes qui l'avaient payé et la dette
 * disparaît du 401. Rend la contre-passation de la facture.
 */
async function toutContrepasser(tx: Transaction, organizationId: string, userId: string, f: Facture, raison: string): Promise<{ contrepassee: string; reglements: number }> {
  refuserAvecAvoirs(f);
  const date = aujourdhui();
  const piece = await pieceSuivante(tx, organizationId, f);
  const regs = await reglementsActifs(tx, f.id);
  for (const r of regs) {
    const origine = await lireEcriture(tx, organizationId, r.ecriture, f.id);
    await passer(tx, organizationId, userId, f.id, contrepasser(origine, piece(), `${f.numero} ${raison} — annulation du règlement ${r.numero}`, date));
    await tx.update(reglementsFournisseur).set({ annuleLe: new Date(), updatedAt: new Date() }).where(eq(reglementsFournisseur.id, r.id));
  }
  const origine = await lireEcriture(tx, organizationId, f.ecriture, f.id);
  const contrepassee = await passer(tx, organizationId, userId, f.id, contrepasser(origine, piece(), `${f.numero} ${raison} — annulation de l'écriture ${f.ecriture}`, date));
  // Facture, règlements et contre-passations se compensent au 401 : ils se lettrent.
  await lettrerPiecesSoldees(tx, organizationId, [f.id], await compteAuxiliaire(tx, organizationId, f.fournisseurId), "401");
  return { contrepassee, reglements: regs.length };
}

export interface LigneCorrigee extends LigneAchat {
  ligneCommandeId?: string | null;
}

export interface CorrectionFacture {
  referenceFournisseur: string;
  dateFacture: string;
  echeance: string;
  notes?: string | null;
  lignes: LigneCorrigee[];
}

/**
 * Modifie une facture comptabilisée. Lignes changées : l'écriture est
 * contrepassée et une nouvelle passée, datées du jour ; le total ne descend
 * pas sous le déjà réglé, et la facture se lettre si elle tombe pile sur ce
 * qui est payé. Référence, dates et notes seules : aucune écriture.
 */
export async function modifierFactureDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  c: CorrectionFacture,
  acteur: ActeurFacture,
): Promise<{ numero: string; reste: number; correction: { contrepassee: string; nouvelle: string } | null }> {
  if (!acteur.administre) throw new Error("Seul qui administre les factures fournisseurs les modifie.");
  if (!c.referenceFournisseur.trim()) throw new Error("Indiquez le numéro de la facture du fournisseur.");
  if (c.echeance < c.dateFacture) throw new Error("L'échéance ne peut pas précéder la date de facture.");
  if (c.lignes.length === 0) throw new Error("Ajoutez au moins une ligne.");
  const avant = await factureVerrouillee(tx, organizationId, id);
  if (avant.statut === "annulee") throw new Error(`${avant.numero} est annulée : elle ne se modifie plus.`);
  const lignesAvant = await tx.select().from(lignesFactureFournisseur).where(eq(lignesFactureFournisseur.factureId, id)).orderBy(asc(lignesFactureFournisseur.ordre));
  const regle = (await reglementsActifs(tx, id)).reduce((s, r) => s + r.montant, 0);
  const compte = await compteAuxiliaire(tx, organizationId, avant.fournisseurId);

  let correction: { contrepassee: string; nouvelle: string } | null = null;
  let totaux = { totalHt: avant.totalHt, totalTva: avant.totalTva, totalTtc: avant.totalTtc };
  let ecriture = avant.ecriture;
  const lignesChangent = lignesFactureChangent(lignesAvant, c.lignes);
  if (lignesChangent) {
    refuserAvecAvoirs(avant);
    const date = aujourdhui();
    const refaite = ecritureFactureFournisseur({
      numero: avant.numero,
      date,
      fournisseur: `${avant.fournisseurNom} (${c.referenceFournisseur.trim()})`,
      compteAuxiliaire: compte,
      lignes: c.lignes,
    });
    const totalTtc = refaite.lignes.find((l) => l.compte === "401")!.credit;
    const totalTva = refaite.lignes.find((l) => l.compte === "4451")?.debit ?? 0;
    const refus = refusTotalFacture(totalTtc, regle);
    if (refus) throw new Error(refus);
    const piece = await pieceSuivante(tx, organizationId, avant);
    const origine = await lireEcriture(tx, organizationId, avant.ecriture, avant.id);
    const contrepassee = await passer(tx, organizationId, acteur.userId, avant.id, contrepasser(origine, piece(), `${avant.numero} rectifiée — annulation de l'écriture ${avant.ecriture}`, date));
    const nouvelle = await passer(tx, organizationId, acteur.userId, avant.id, { ...refaite, piece: piece(), libelle: `${refaite.libelle} (rectifiée)` });
    correction = { contrepassee, nouvelle };
    ecriture = nouvelle;
    totaux = { totalHt: totalTtc - totalTva, totalTva, totalTtc };
    await tx.delete(lignesFactureFournisseur).where(eq(lignesFactureFournisseur.factureId, id));
    await tx.insert(lignesFactureFournisseur).values(
      c.lignes.map((l, ordre) => ({
        id: newId(),
        organizationId,
        factureId: id,
        ligneCommandeId: l.ligneCommandeId ?? null,
        designation: l.designation.trim(),
        quantite: l.quantite,
        prixUnitaireHt: l.prixUnitaireHt,
        tauxTva: l.tauxTva,
        compteAchat: l.compteAchat,
        ordre,
      })),
    );
  }

  const apres = {
    referenceFournisseur: c.referenceFournisseur.trim(),
    dateFacture: c.dateFacture,
    echeance: c.echeance,
    notes: c.notes?.trim() || null,
    ecriture,
    ...totaux,
  };
  await tx
    .update(facturesFournisseur)
    .set({ ...apres, updatedAt: new Date(), version: sql`${facturesFournisseur.version} + 1` })
    .where(eq(facturesFournisseur.id, id));
  const reste = totaux.totalTtc - avant.avoirs - regle;
  if (correction && reste === 0) await lettrerPiecesSoldees(tx, organizationId, [id], compte, "401");
  await journaliser(tx, organizationId, acteur.userId, "facture_fournisseur.modifier", id, resume(avant), {
    ...resume({ ...avant, ...apres }),
    ...(correction ? { contrepassee: correction.contrepassee } : {}),
  });
  return { numero: avant.numero, reste, correction };
}

/**
 * Annule une facture, motif obligatoire. Qui la saisit l'annule tant
 * qu'aucun règlement n'est passé ; qui administre, même réglée : ses
 * règlements sont alors contrepassés aussi. Elle garde son numéro, reste
 * visible, barrée, et sort des dettes.
 */
export async function annulerFactureFournisseurDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  motif: string,
  acteur: ActeurFacture,
): Promise<{ numero: string; contrepassee: string; reglements: number }> {
  if (motif.trim().length < 3) throw new Error("Indiquez le motif de l'annulation.");
  const f = await factureVerrouillee(tx, organizationId, id);
  if (f.statut === "annulee") throw new Error(`${f.numero} est déjà annulée.`);
  const regs = await reglementsActifs(tx, id);
  if (!acteur.administre && !(acteur.saisit && regs.length === 0)) {
    throw new Error(regs.length > 0 ? `${f.numero} a reçu un règlement : seul qui administre les factures l'annule.` : "Droit insuffisant pour annuler cette facture.");
  }
  const r = await toutContrepasser(tx, organizationId, acteur.userId, f, "annulée");
  await tx
    .update(facturesFournisseur)
    .set({ statut: "annulee", motifAnnulation: motif.trim().slice(0, 300), annulationEcriture: r.contrepassee, updatedAt: new Date(), version: sql`${facturesFournisseur.version} + 1` })
    .where(eq(facturesFournisseur.id, id));
  await journaliser(tx, organizationId, acteur.userId, "facture_fournisseur.annuler", id, resume(f), { numero: f.numero, motif: motif.trim(), ...r });
  return { numero: f.numero, ...r };
}

/**
 * Met une facture à la corbeille (`deleted_at`), réservé à qui administre.
 * Si elle n'était pas annulée, ses règlements et son écriture sont d'abord
 * contrepassés. Le numéro n'est jamais réattribué ; le justificatif reste au
 * dépôt, le journal d'audit la garde.
 */
export async function supprimerFactureDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  acteur: ActeurFacture,
): Promise<{ numero: string; contrepassee: string | null }> {
  if (!acteur.administre) throw new Error("Seul qui administre les factures fournisseurs les supprime.");
  const f = await factureVerrouillee(tx, organizationId, id);
  const contrepassee = f.statut === "annulee" ? null : (await toutContrepasser(tx, organizationId, acteur.userId, f, "supprimée")).contrepassee;
  await tx
    .update(facturesFournisseur)
    .set({ deletedAt: new Date(), updatedAt: new Date(), version: sql`${facturesFournisseur.version} + 1` })
    .where(eq(facturesFournisseur.id, id));
  await journaliser(tx, organizationId, acteur.userId, "facture_fournisseur.supprimer", id, resume(f), { numero: f.numero, supprimee: true, contrepassee });
  return { numero: f.numero, contrepassee };
}
