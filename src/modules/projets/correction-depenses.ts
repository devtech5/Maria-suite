import "server-only";

import { and, asc, count, eq, isNull, sql } from "drizzle-orm";

import { auditLogs } from "@/db/schema";
import { contrepasser, type Ecriture } from "@/lib/comptabilite/ecritures";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";
import { enregistrerEcritureDans } from "@/modules/comptabilite/enregistrement";
import { ecritures, lignesEcriture } from "@/modules/comptabilite/schema";
import { tiers } from "@/modules/tiers/schema";

import { categorieConnue, depenseToucheEcriture, ecritureDepense } from "./calcul";
import { refusPlafond } from "@/modules/tresorerie/plafonds";
import { depenses, projets } from "./schema";

/**
 * Corriger une dépense après coup.
 *
 * Tant qu'elle n'est pas payée, elle se corrige librement. Payée, elle a passé
 * son écriture : on ne la réécrit jamais, on la contrepasse — datée du jour —
 * et, pour une modification qui touche l'argent, on en passe une nouvelle sur
 * le même compte de trésorerie. Annuler une dépense payée contrepasse son
 * paiement ; la supprimer aussi, si elle ne l'était pas déjà.
 */

type Depense = typeof depenses.$inferSelect;

export interface ActeurDepense {
  userId: string;
  /** Détient le droit d'approuver : un bon approuvé qu'il corrige garde son approbation. */
  approuve: boolean;
  /** Détient `depense.administrer`. */
  administre: boolean;
  estProprietaire: boolean;
}

const aujourdhui = () => new Date().toISOString().slice(0, 10);

async function depenseVerrouillee(tx: Transaction, organizationId: string, id: string): Promise<Depense & { projetNom: string | null }> {
  const [l] = await tx
    .select({ depense: depenses, projetNom: projets.nom })
    .from(depenses)
    .leftJoin(projets, eq(projets.id, depenses.projetId))
    .where(and(eq(depenses.id, id), eq(depenses.organizationId, organizationId), isNull(depenses.deletedAt)))
    .for("update", { of: depenses });
  if (!l) throw new Error("Dépense introuvable.");
  return { ...l.depense, projetNom: l.projetNom };
}

async function ecritureDeLaDepense(tx: Transaction, organizationId: string, d: Depense): Promise<Ecriture> {
  if (!d.ecriture) throw new Error(`${d.numero} n'a pas d'écriture.`);
  const [e] = await tx
    .select({ id: ecritures.id, journal: ecritures.journal, date: ecritures.dateEcriture, piece: ecritures.pieceNumero, libelle: ecritures.libelle })
    .from(ecritures)
    .where(and(eq(ecritures.organizationId, organizationId), eq(ecritures.numero, d.ecriture), eq(ecritures.pieceId, d.id)));
  if (!e) throw new Error(`L'écriture ${d.ecriture} de ${d.numero} est introuvable.`);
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

/** Pièces des écritures de correction : DPS-2026-00012-2, -3… à la suite de celles déjà passées. */
async function pieceSuivante(tx: Transaction, organizationId: string, d: Depense): Promise<(decalage: number) => string> {
  const [r] = await tx.select({ n: count() }).from(ecritures).where(and(eq(ecritures.organizationId, organizationId), eq(ecritures.pieceId, d.id)));
  const passees = Number(r?.n ?? 0);
  return (decalage) => `${d.numero}-${passees + 1 + decalage}`;
}

async function passer(tx: Transaction, organizationId: string, userId: string, depenseId: string, ecriture: Ecriture): Promise<string> {
  return enregistrerEcritureDans(tx, ecriture, { organizationId, userId, origine: "bon_caisse", pieceId: depenseId, exercice: ecriture.date.slice(0, 4), dateIso: ecriture.date });
}

async function journaliser(tx: Transaction, organizationId: string, userId: string, action: string, id: string, avant: unknown, apres: unknown) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "depense", entityId: id, before: avant, after: apres });
}

const resume = (d: Pick<Depense, "numero" | "projetId" | "objet" | "categorie" | "fournisseurId" | "fournisseurLibelle" | "montant" | "tauxTva" | "statut" | "ecriture">) => ({
  numero: d.numero,
  projetId: d.projetId,
  objet: d.objet,
  categorie: d.categorie,
  fournisseurId: d.fournisseurId,
  fournisseurLibelle: d.fournisseurLibelle,
  montant: d.montant,
  tauxTva: d.tauxTva,
  statut: d.statut,
  ecriture: d.ecriture,
});

export interface CorrectionDepense {
  projetId: string | null;
  objet: string;
  categorie: string;
  fournisseurId: string | null;
  fournisseurLibelle: string | null;
  montant: number;
  tauxTva: number;
}

/**
 * Modifie une dépense. En attente : par son demandeur ou qui administre.
 * Approuvée ou payée : par qui administre. Une dépense approuvée garde son
 * approbation si celui qui la corrige pouvait l'approuver ; sinon elle
 * repasse à l'approbation. Payée, elle le reste : si le montant, la nature,
 * la TVA ou le projet changent, l'écriture est contrepassée et une nouvelle
 * passée, datées du jour, sur le même compte de trésorerie.
 */
export async function modifierDepenseDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  c: CorrectionDepense,
  acteur: ActeurDepense,
): Promise<{ numero: string; statut: Depense["statut"]; approbationRetiree: boolean; correction: { contrepassee: string; nouvelle: string } | null }> {
  if (c.objet.trim().length < 3) throw new Error("Décrivez l'achat : quoi, pour quoi.");
  if (!categorieConnue(c.categorie)) throw new Error("Nature de dépense inconnue.");
  if (!Number.isInteger(c.montant) || c.montant <= 0) throw new Error("Montant invalide.");
  if (!Number.isInteger(c.tauxTva) || c.tauxTva < 0) throw new Error("Taux de TVA invalide.");
  const avant = await depenseVerrouillee(tx, organizationId, id);
  if (avant.statut === "rejetee" || avant.statut === "annulee") throw new Error(`${avant.numero} est close : elle ne se modifie plus.`);
  const sienne = avant.demandeeParUserId === acteur.userId;
  if (!acteur.administre && !(sienne && avant.statut === "demandee")) {
    throw new Error("Seul le demandeur, tant qu'elle attend l'approbation, ou qui administre les dépenses, peut la modifier.");
  }
  if (c.fournisseurId) {
    const [f] = await tx.select({ id: tiers.id }).from(tiers).where(and(eq(tiers.id, c.fournisseurId), eq(tiers.organizationId, organizationId), isNull(tiers.deletedAt)));
    if (!f) throw new Error("Fournisseur introuvable.");
  }
  // Un montant augmenté se décide de nouveau : au-delà de son plafond, on ne le peut pas.
  const auDela = c.montant > avant.montant ? await refusPlafond(tx, organizationId, acteur, c.montant) : null;
  if (avant.statut === "payee" && auDela) throw new Error(auDela);
  let projetNom: string | null = null;
  if (c.projetId) {
    const [p] = await tx.select({ nom: projets.nom, statut: projets.statut }).from(projets).where(and(eq(projets.id, c.projetId), eq(projets.organizationId, organizationId), isNull(projets.deletedAt)));
    if (!p) throw new Error("Projet introuvable.");
    if (c.projetId !== avant.projetId && (p.statut === "termine" || p.statut === "annule")) throw new Error("Ce projet est clos : il n'accepte plus de dépense.");
    projetNom = p.nom;
  }

  let correction: { contrepassee: string; nouvelle: string } | null = null;
  if (avant.statut === "payee" && depenseToucheEcriture(avant, c)) {
    if (!categorieConnue(c.categorie)) throw new Error("Nature de dépense inconnue.");
    const date = aujourdhui();
    const piece = await pieceSuivante(tx, organizationId, avant);
    const origine = await ecritureDeLaDepense(tx, organizationId, avant);
    const contrepassee = await passer(tx, organizationId, acteur.userId, avant.id, contrepasser(origine, piece(0), `${avant.numero} rectifiée — annulation de l'écriture ${avant.ecriture}`, date));
    // Le même compte de trésorerie : la ligne au crédit de l'écriture d'origine.
    const caisse = origine.lignes.find((l) => l.credit > 0);
    const refaite = ecritureDepense({
      numero: avant.numero,
      date,
      objet: c.objet.trim(),
      categorie: c.categorie,
      montant: c.montant,
      tauxTvaBp: c.tauxTva,
      moyen: avant.moyen ?? "especes",
      projet: projetNom,
      tresorerie: caisse ? { numero: caisse.compte, libelle: caisse.libelleCompte, journal: origine.journal === "BQ" ? "BQ" : "CA" } : null,
    });
    const nouvelle = await passer(tx, organizationId, acteur.userId, avant.id, { ...refaite, piece: piece(1) });
    correction = { contrepassee, nouvelle };
  }

  const peutApprouver = acteur.approuve && !auDela && (!sienne || acteur.estProprietaire);
  const approbationRetiree = avant.statut === "approuvee" && !peutApprouver;
  const statut = approbationRetiree ? "demandee" : avant.statut;
  const apres = {
    projetId: c.projetId,
    objet: c.objet.trim(),
    categorie: c.categorie,
    fournisseurId: c.fournisseurId,
    fournisseurLibelle: c.fournisseurLibelle?.trim() || null,
    montant: c.montant,
    tauxTva: c.tauxTva,
    statut,
    ecriture: correction?.nouvelle ?? avant.ecriture,
  };
  await tx
    .update(depenses)
    .set({
      ...apres,
      ...(approbationRetiree ? { approuveeLe: null, approuveeParUserId: null } : {}),
      updatedAt: new Date(),
      version: sql`${depenses.version} + 1`,
    })
    .where(eq(depenses.id, avant.id));
  await journaliser(tx, organizationId, acteur.userId, "depense.modifier", avant.id, resume(avant), { ...resume({ ...avant, ...apres }), ...(correction ? { contrepassee: correction.contrepassee } : {}) });
  return { numero: avant.numero, statut, approbationRetiree, correction };
}

/**
 * Annule une dépense PAYÉE, motif obligatoire : son écriture est contrepassée,
 * datée du jour — l'argent revient au compte qui l'avait payée. Réservé à qui
 * administre les dépenses. (Une dépense non payée s'annule par le circuit
 * ordinaire, `cloreDepenseDans`.)
 */
export async function annulerDepensePayeeDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  motif: string,
  acteur: ActeurDepense,
): Promise<{ numero: string; montant: number; contrepassee: string }> {
  if (!acteur.administre) throw new Error("Seul qui administre les dépenses annule une dépense payée.");
  if (motif.trim().length < 3) throw new Error("Indiquez le motif de l'annulation.");
  const d = await depenseVerrouillee(tx, organizationId, id);
  if (d.statut !== "payee") throw new Error(`${d.numero} n'est pas payée.`);
  const piece = await pieceSuivante(tx, organizationId, d);
  const origine = await ecritureDeLaDepense(tx, organizationId, d);
  const contrepassee = await passer(tx, organizationId, acteur.userId, d.id, contrepasser(origine, piece(0), `${d.numero} annulée — annulation de l'écriture ${d.ecriture}`, aujourdhui()));
  await tx
    .update(depenses)
    .set({ statut: "annulee", motif: motif.trim().slice(0, 300), annulationEcriture: contrepassee, updatedAt: new Date(), version: sql`${depenses.version} + 1` })
    .where(eq(depenses.id, d.id));
  await journaliser(tx, organizationId, acteur.userId, "depense.annuler", d.id, resume(d), { numero: d.numero, statut: "annulee", motif: motif.trim(), contrepassee });
  return { numero: d.numero, montant: d.montant, contrepassee };
}

/**
 * Met une dépense à la corbeille (`deleted_at`). Son demandeur la retire
 * tant qu'elle attend, ou une fois close ; qui administre, toujours. Payée
 * (et pas déjà annulée), son écriture est d'abord contrepassée. Le numéro
 * n'est jamais réattribué.
 */
export async function supprimerDepenseDans(
  tx: Transaction,
  organizationId: string,
  id: string,
  acteur: ActeurDepense,
): Promise<{ numero: string; montant: number; contrepassee: string | null }> {
  const d = await depenseVerrouillee(tx, organizationId, id);
  const sienne = d.demandeeParUserId === acteur.userId;
  const close = d.statut === "demandee" || d.statut === "rejetee" || d.statut === "annulee";
  if (!acteur.administre && !(sienne && close)) throw new Error("Seul le demandeur, tant qu'elle n'est ni approuvée ni payée, ou qui administre les dépenses, peut la supprimer.");
  let contrepassee: string | null = null;
  if (d.statut === "payee") {
    const piece = await pieceSuivante(tx, organizationId, d);
    const origine = await ecritureDeLaDepense(tx, organizationId, d);
    contrepassee = await passer(tx, organizationId, acteur.userId, d.id, contrepasser(origine, piece(0), `${d.numero} supprimée — annulation de l'écriture ${d.ecriture}`, aujourdhui()));
  }
  await tx
    .update(depenses)
    .set({ deletedAt: new Date(), updatedAt: new Date(), version: sql`${depenses.version} + 1` })
    .where(eq(depenses.id, d.id));
  await journaliser(tx, organizationId, acteur.userId, "depense.supprimer", d.id, resume(d), { numero: d.numero, supprimee: true, contrepassee });
  return { numero: d.numero, montant: d.montant, contrepassee };
}
