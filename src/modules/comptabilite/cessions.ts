import "server-only";

import { and, desc, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { prochainNumero, type Transaction } from "@/lib/sequences";
import { actifs } from "@/modules/actifs/schema";
import { contrepasserDans } from "@/modules/fiscalite/exercice";
import { compteDe, exigerProvision } from "@/modules/tresorerie/creation";

import { exigerExerciceOuvert, extrairePlan, journaliserImmobilisation, verrouillerImmobilisations } from "./amortissements";
import { categorieImmobilisationConnue, cumulAuJour, dotationDe, type PlanAmortissement } from "./amortissements-regles";
import { cessionsImmobilisation, dotationsAmortissement, plansAmortissement } from "./amortissements-schema";
import { ecritureEncaissementBien, ecritureSortieBien, ecritureVenteBien, MOTIFS_SORTIE, prixConseille, refusSortie, resultatSortie, type SaisieSortie } from "./cessions-regles";
import { enregistrerEcritureDans } from "./enregistrement";

export type Cession = typeof cessionsImmobilisation.$inferSelect;
export interface CessionVue extends Cession {
  code: string;
  designation: string;
}

/** Les sorties de l'entreprise, la plus récente d'abord ; les annulées restent, avec leur motif. */
export async function cessionsDe(organizationId: string): Promise<CessionVue[]> {
  const lignes = await db
    .select({ c: cessionsImmobilisation, code: actifs.code, designation: actifs.designation })
    .from(cessionsImmobilisation)
    .innerJoin(plansAmortissement, eq(plansAmortissement.id, cessionsImmobilisation.planId))
    .innerJoin(actifs, eq(actifs.id, plansAmortissement.actifId))
    .where(and(eq(cessionsImmobilisation.organizationId, organizationId), isNull(cessionsImmobilisation.deletedAt)))
    .orderBy(desc(cessionsImmobilisation.sortieLe), desc(cessionsImmobilisation.numero));
  return lignes.map(({ c, ...a }) => ({ ...c, ...a }));
}

/** Le plan d'un actif, pour sa fiche dans le parc ; nul s'il n'en a pas. */
export async function planDeActif(organizationId: string, actifId: string): Promise<PlanAmortissement | null> {
  const [p] = await db
    .select()
    .from(plansAmortissement)
    .where(and(eq(plansAmortissement.organizationId, organizationId), eq(plansAmortissement.actifId, actifId), isNull(plansAmortissement.deletedAt)));
  return p ? extrairePlan(p) : null;
}

// --------------------------------------------------------------- écriture

/**
 * Sort un bien : le plan s'arrête au jour dit, l'écriture de sortie solde sa
 * valeur et son usure, celle de vente constate le prix. La dotation de l'année
 * de sortie passe avec les autres en fin d'exercice, jusqu'au jour de sortie.
 */
export async function sortirBienDans(
  tx: Transaction,
  organizationId: string,
  planId: string,
  saisie: SaisieSortie,
  encaissement: { compteTresorerieId: string } | null,
  aujourdhui: string,
  userId: string,
): Promise<{ id: string; numero: string; code: string; resultat: number }> {
  await verrouillerImmobilisations(tx, organizationId);
  const [ligne] = await tx
    .select({ plan: plansAmortissement, code: actifs.code, designation: actifs.designation, statut: actifs.statut })
    .from(plansAmortissement)
    .innerJoin(actifs, eq(actifs.id, plansAmortissement.actifId))
    .where(and(eq(plansAmortissement.id, planId), eq(plansAmortissement.organizationId, organizationId), isNull(plansAmortissement.deletedAt)));
  if (!ligne || !categorieImmobilisationConnue(ligne.plan.categorie)) throw new Error("Immobilisation introuvable.");
  if (ligne.plan.sortieLe) throw new Error("Ce bien est déjà sorti.");
  const plan = extrairePlan(ligne.plan);
  const refus = refusSortie(plan, saisie, aujourdhui);
  if (refus) throw new Error(refus);
  const categorie = ligne.plan.categorie;
  const exercice = saisie.sortieLe.slice(0, 4);
  await exigerExerciceOuvert(tx, organizationId, exercice);

  // L'usure soldée doit être celle que la comptabilité porte : toutes les
  // dotations d'avant passées, aucune à partir de l'année de sortie.
  const passees = new Set((await tx.select({ e: dotationsAmortissement.exercice }).from(dotationsAmortissement).where(eq(dotationsAmortissement.planId, planId))).map((d) => d.e));
  const trop = [...passees].filter((e) => e >= exercice).sort()[0];
  if (trop) throw new Error(`Les dotations de ${trop} sont déjà passées : annulez-les, sortez le bien, puis repassez-les.`);
  for (let a = Number(plan.repriseExercice ?? plan.miseEnService.slice(0, 4)); a < Number(exercice); a++) {
    if (dotationDe(plan, String(a)) > 0 && !passees.has(String(a))) throw new Error(`Passez d'abord les dotations de ${a} : l'usure de ce bien n'est pas encore en comptabilité.`);
  }

  const cumul = cumulAuJour(plan, saisie.sortieLe);
  const numero = await prochainNumero(tx, organizationId, { cle: "cession_immobilisation", prefix: `CES-${exercice}-`, padding: 5, periode: exercice });
  const libelle = `${MOTIFS_SORTIE[saisie.motif]}, ${ligne.code} ${ligne.designation}`;
  const contexte = { organizationId, userId, origine: "cession" as const, pieceId: null, exercice, dateIso: saisie.sortieLe };
  const commun = { categorie, date: saisie.sortieLe, piece: numero, libelle };
  const ecritureSortie = await enregistrerEcritureDans(tx, ecritureSortieBien({ ...commun, valeur: plan.valeur, cumul }), contexte);
  const ecritureVente = saisie.motif === "vente" ? await enregistrerEcritureDans(tx, ecritureVenteBien({ ...commun, piece: `${numero}-V`, prixHt: saisie.prixHt, taxe: saisie.taxe }), contexte) : null;

  const [c] = await tx
    .insert(cessionsImmobilisation)
    .values({
      organizationId,
      planId,
      numero,
      ...saisie,
      valeur: plan.valeur,
      cumul,
      prixConseille: prixConseille(plan, saisie.sortieLe, saisie.etat),
      statutAvant: ligne.statut,
      ecritureSortie,
      ecritureVente,
      userId,
    })
    .returning();
  await tx.update(plansAmortissement).set({ sortieLe: saisie.sortieLe, updatedAt: new Date(), version: sql`${plansAmortissement.version} + 1` }).where(eq(plansAmortissement.id, planId));
  await tx.update(actifs).set({ statut: "cede", updatedAt: new Date(), version: sql`${actifs.version} + 1` }).where(eq(actifs.id, ligne.plan.actifId));
  const resultat = resultatSortie(c);
  await journaliserImmobilisation(tx, organizationId, userId, "immobilisation.sortir", planId, { numero, actif: ligne.code, ...saisie, valeur: plan.valeur, cumul, resultat });
  if (encaissement && saisie.motif === "vente") await encaisserVenteDans(tx, organizationId, c.id, { ...encaissement, date: saisie.sortieLe }, aujourdhui, userId);
  return { id: c.id, numero, code: ligne.code, resultat };
}

async function sortieActive(tx: Transaction, organizationId: string, id: string): Promise<Cession> {
  const [c] = await tx
    .select()
    .from(cessionsImmobilisation)
    .where(and(eq(cessionsImmobilisation.id, id), eq(cessionsImmobilisation.organizationId, organizationId), isNull(cessionsImmobilisation.deletedAt)))
    .for("update");
  if (!c) throw new Error("Sortie introuvable.");
  if (c.annuleeLe) throw new Error("Cette sortie est annulée.");
  return c;
}

/** Encaisse le prix d'une vente, en une fois. */
export async function encaisserVenteDans(tx: Transaction, organizationId: string, id: string, v: { compteTresorerieId: string; date: string }, aujourdhui: string, userId: string): Promise<{ numero: string; montant: number }> {
  const c = await sortieActive(tx, organizationId, id);
  if (c.motif !== "vente") throw new Error("Cette sortie n'est pas une vente.");
  if (c.encaisseeLe) throw new Error("Cette vente est déjà encaissée.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date) || v.date < c.sortieLe || v.date > aujourdhui) throw new Error("L'encaissement se date entre la vente et aujourd'hui.");
  const compte = await compteDe(tx, organizationId, v.compteTresorerieId);
  const montant = c.prixHt + c.taxe;
  const ecritureEncaissement = await enregistrerEcritureDans(
    tx,
    ecritureEncaissementBien({
      montant,
      tresorerie: { numero: compte.numero, libelle: compte.libelle, journal: compte.nature === "banque" ? "BQ" : "CA" },
      date: v.date,
      piece: `${c.numero}-E`,
      libelle: `Encaissement ${c.numero}, ${c.acquereur ?? ""}`,
    }),
    { organizationId, userId, origine: "cession", pieceId: null, exercice: v.date.slice(0, 4), dateIso: v.date },
  );
  await tx
    .update(cessionsImmobilisation)
    .set({ encaisseeLe: v.date, compteTresorerieId: compte.id, ecritureEncaissement, updatedAt: new Date(), version: sql`${cessionsImmobilisation.version} + 1` })
    .where(eq(cessionsImmobilisation.id, id));
  await journaliserImmobilisation(tx, organizationId, userId, "immobilisation.encaisser", c.planId, { numero: c.numero, montant, compte: compte.nom });
  return { numero: c.numero, montant };
}

/** Annule une sortie : ses écritures sont contrepassées à leur date, le bien revient au parc. */
export async function annulerSortieDans(tx: Transaction, organizationId: string, id: string, motif: string, userId: string): Promise<{ numero: string }> {
  const raison = motif.trim();
  if (raison.length < 3) throw new Error("Dites pourquoi la sortie est annulée.");
  await verrouillerImmobilisations(tx, organizationId);
  const c = await sortieActive(tx, organizationId, id);
  const exercice = c.sortieLe.slice(0, 4);
  await exigerExerciceOuvert(tx, organizationId, exercice);
  const doter = await tx.select({ e: dotationsAmortissement.exercice }).from(dotationsAmortissement).where(eq(dotationsAmortissement.planId, c.planId));
  if (doter.some((d) => d.e >= exercice)) throw new Error(`Les dotations de ${exercice} sont déjà passées : annulez-les d'abord.`);
  if (c.ecritureEncaissement && c.compteTresorerieId) {
    if (c.encaisseeLe!.slice(0, 4) !== exercice) await exigerExerciceOuvert(tx, organizationId, c.encaisseeLe!.slice(0, 4));
    const compte = await compteDe(tx, organizationId, c.compteTresorerieId);
    await exigerProvision(tx, organizationId, compte, c.prixHt + c.taxe);
    await contrepasserDans(tx, organizationId, c.ecritureEncaissement, { origine: "cession", date: c.encaisseeLe!, motif: raison, pieceId: null }, userId);
  }
  for (const e of [c.ecritureVente, c.ecritureSortie]) {
    if (e) await contrepasserDans(tx, organizationId, e, { origine: "cession", date: c.sortieLe, motif: raison, pieceId: null }, userId);
  }
  await tx
    .update(cessionsImmobilisation)
    .set({ annuleeLe: new Date(), motifAnnulation: raison, updatedAt: new Date(), version: sql`${cessionsImmobilisation.version} + 1` })
    .where(eq(cessionsImmobilisation.id, id));
  const [p] = await tx
    .update(plansAmortissement)
    .set({ sortieLe: null, updatedAt: new Date(), version: sql`${plansAmortissement.version} + 1` })
    .where(eq(plansAmortissement.id, c.planId))
    .returning({ actifId: plansAmortissement.actifId });
  await tx.update(actifs).set({ statut: c.statutAvant, updatedAt: new Date(), version: sql`${actifs.version} + 1` }).where(eq(actifs.id, p.actifId));
  await journaliserImmobilisation(tx, organizationId, userId, "immobilisation.annuler_sortie", c.planId, { numero: c.numero, motif: raison });
  return { numero: c.numero };
}
