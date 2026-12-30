import "server-only";

import { and, asc, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { newId } from "@/lib/ids";
import type { Transaction } from "@/lib/sequences";
import { actifs, type TypeActif } from "@/modules/actifs/schema";
import { contrepasserDans, exerciceClos, exerciceTermine, pieceLibre } from "@/modules/fiscalite/exercice";
import { impotsBenefices } from "@/modules/fiscalite/schema";

import {
  CATEGORIES_IMMOBILISATION,
  categorieDuType,
  categorieImmobilisationConnue,
  cumulAu,
  dotationDe,
  ecritureDotations,
  refusPlan,
  type CategorieImmobilisation,
  type PlanAmortissement,
} from "./amortissements-regles";
import { cessionsImmobilisation, dotationsAmortissement, plansAmortissement } from "./amortissements-schema";
import { enregistrerEcritureDans } from "./enregistrement";
import { soldesAuJour } from "./requetes";

export interface Immobilisation {
  planId: string;
  actifId: string;
  code: string;
  designation: string;
  categorie: CategorieImmobilisation;
  plan: PlanAmortissement;
  /** Dotation, cumul et valeur nette de l'exercice demandé, d'après le plan. */
  dotation: number;
  cumul: number;
  valeurNette: number;
  /** Exercices déjà passés en écriture : le plan ne se change plus tant qu'il y en a. */
  exercicesPasses: string[];
}

export interface ActifSansPlan {
  id: string;
  code: string;
  designation: string;
  valeur: number;
  acquisLe: string | null;
  categorie: CategorieImmobilisation;
}

export async function immobilisationsDe(organizationId: string, exercice: string): Promise<Immobilisation[]> {
  const [lignes, passees] = await Promise.all([
    db
      .select({ plan: plansAmortissement, code: actifs.code, designation: actifs.designation })
      .from(plansAmortissement)
      .innerJoin(actifs, eq(actifs.id, plansAmortissement.actifId))
      .where(and(eq(plansAmortissement.organizationId, organizationId), isNull(plansAmortissement.deletedAt)))
      .orderBy(asc(plansAmortissement.categorie), asc(actifs.code)),
    db
      .select({ planId: dotationsAmortissement.planId, exercice: dotationsAmortissement.exercice })
      .from(dotationsAmortissement)
      .where(eq(dotationsAmortissement.organizationId, organizationId))
      .orderBy(asc(dotationsAmortissement.exercice)),
  ]);
  return lignes.flatMap(({ plan: p, code, designation }) => {
    if (!categorieImmobilisationConnue(p.categorie)) return [];
    const cumul = p.miseEnService <= `${exercice}-12-31` ? cumulAu(p, exercice) : 0;
    return [
      {
        planId: p.id,
        actifId: p.actifId,
        code,
        designation,
        categorie: p.categorie,
        plan: p,
        dotation: dotationDe(p, exercice),
        cumul,
        valeurNette: p.valeur - cumul,
        exercicesPasses: passees.filter((d) => d.planId === p.id).map((d) => d.exercice),
      },
    ];
  });
}

/** Actifs de l'entreprise, encore au parc, sans plan d'amortissement. */
export async function actifsSansPlan(organizationId: string): Promise<ActifSansPlan[]> {
  const lignes = await db
    .select({ id: actifs.id, code: actifs.code, designation: actifs.designation, valeur: actifs.valeurAcquisition, acquisLe: actifs.dateAcquisition, type: actifs.type })
    .from(actifs)
    .leftJoin(plansAmortissement, and(eq(plansAmortissement.actifId, actifs.id), isNull(plansAmortissement.deletedAt)))
    .where(and(eq(actifs.organizationId, organizationId), isNull(actifs.deletedAt), isNull(actifs.proprietaireId), isNull(plansAmortissement.id), sql`${actifs.statut} <> 'cede'`))
    .orderBy(sql`${actifs.valeurAcquisition} desc`, asc(actifs.code));
  return lignes.map(({ type, ...l }) => ({ ...l, categorie: categorieDuType(type as TypeActif) }));
}

export interface EcartImmobilisation {
  compte: string;
  libelle: string;
  /** Somme des valeurs des plans encore au bilan. */
  plans: number;
  /** Solde du compte en comptabilité à la même date. */
  comptabilite: number;
}

/**
 * Compare les plans aux comptes d'immobilisation. Un bien passé en charge, ou
 * jamais comptabilisé, donnerait un actif net négatif une fois amorti : cela
 * se voit ici avant de passer la dotation.
 */
export async function ecartsImmobilisations(organizationId: string, exercice: string, immobilisations: readonly Immobilisation[]): Promise<EcartImmobilisation[]> {
  const fin = `${exercice}-12-31`;
  const soldes = await soldesAuJour(organizationId, fin);
  const ecarts: EcartImmobilisation[] = [];
  for (const [cle, c] of Object.entries(CATEGORIES_IMMOBILISATION)) {
    const plans = immobilisations.filter((i) => i.categorie === cle && i.plan.miseEnService <= fin && !(i.plan.sortieLe && i.plan.sortieLe <= fin)).reduce((s, i) => s + i.plan.valeur, 0);
    if (plans === 0) continue;
    const comptabilite = soldes.filter((s) => s.compte.startsWith(c.compte)).reduce((s, l) => s + l.debit - l.credit, 0);
    if (plans !== comptabilite) ecarts.push({ compte: c.compte, libelle: c.libelle, plans, comptabilite });
  }
  return ecarts;
}

/** Montants passés en écriture, par exercice. */
export async function dotationsPassees(organizationId: string): Promise<{ exercice: string; montant: number; ecriture: string }[]> {
  const lignes = await db.execute<{ exercice: string; montant: string; ecriture: string }>(sql`
    select exercice, sum(montant) as montant, min(ecriture) as ecriture from dotations_amortissement
    where organization_id = ${organizationId} group by exercice order by exercice desc
  `);
  return lignes.map((l) => ({ ...l, montant: Number(l.montant) }));
}

// --------------------------------------------------------------- écriture

export async function journaliserImmobilisation(tx: Transaction, organizationId: string, userId: string, action: string, entiteId: string, apres: Record<string, unknown>) {
  await tx.insert(auditLogs).values({ id: newId(), organizationId, userId, action, entityType: "immobilisation", entityId: entiteId, after: apres });
}

export const verrouillerImmobilisations = (tx: Transaction, organizationId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`cloture:${organizationId}`}))`);

export async function enregistrerPlanDans(tx: Transaction, organizationId: string, actifId: string, categorie: string, plan: PlanAmortissement, userId: string): Promise<{ code: string }> {
  if (!categorieImmobilisationConnue(categorie)) throw new Error("Choisissez la catégorie de l'immobilisation.");
  const refus = refusPlan(plan);
  if (refus) throw new Error(refus);
  await verrouillerImmobilisations(tx, organizationId);
  const [actif] = await tx
    .select({ code: actifs.code, proprietaireId: actifs.proprietaireId })
    .from(actifs)
    .where(and(eq(actifs.id, actifId), eq(actifs.organizationId, organizationId), isNull(actifs.deletedAt)));
  if (!actif) throw new Error("Actif introuvable.");
  if (actif.proprietaireId) throw new Error("Ce bien appartient à un client : l'entreprise ne l'amortit pas.");
  const [existant] = await tx.select().from(plansAmortissement).where(eq(plansAmortissement.actifId, actifId));
  if (existant) {
    const [sortie] = await tx
      .select({ numero: cessionsImmobilisation.numero })
      .from(cessionsImmobilisation)
      .where(and(eq(cessionsImmobilisation.planId, existant.id), isNull(cessionsImmobilisation.annuleeLe)));
    if (sortie) throw new Error(`Ce bien est sorti (${sortie.numero}) : annulez d'abord sa sortie.`);
  }
  const passees = existant ? await tx.select({ exercice: dotationsAmortissement.exercice }).from(dotationsAmortissement).where(eq(dotationsAmortissement.planId, existant.id)) : [];
  if (existant && passees.length > 0) {
    // Une dotation passée fige le plan, sauf la sortie du bien, qui arrive après.
    const { sortieLe: avant, ...fige } = extrairePlan(existant);
    const { sortieLe: apres, ...voulu } = plan;
    const dernier = passees.map((p) => p.exercice).sort().at(-1)!;
    const sortieLibre = apres === avant || ((apres === null || apres > `${dernier}-12-31`) && (avant === null || avant > `${dernier}-12-31`));
    if (existant.categorie !== categorie || JSON.stringify(fige) !== JSON.stringify(ordonner(voulu)) || !sortieLibre) {
      throw new Error(`Une dotation est passée jusqu'en ${dernier} : annulez-la avant de changer le plan. Seule une sortie postérieure se note librement.`);
    }
  }
  const valeurs = { categorie, ...plan };
  const [p] = await tx
    .insert(plansAmortissement)
    .values({ organizationId, actifId, ...valeurs })
    .onConflictDoUpdate({ target: plansAmortissement.actifId, set: { ...valeurs, deletedAt: null, updatedAt: new Date(), version: sql`${plansAmortissement.version} + 1` } })
    .returning({ id: plansAmortissement.id });
  await journaliserImmobilisation(tx, organizationId, userId, "immobilisation.plan", p.id, { actif: actif.code, ...valeurs });
  return { code: actif.code };
}

type PlanFige = Omit<PlanAmortissement, "sortieLe">;
const ordonner = (p: PlanFige): PlanFige => ({
  valeur: p.valeur,
  valeurResiduelle: p.valeurResiduelle,
  miseEnService: p.miseEnService,
  dureeMois: p.dureeMois,
  repriseExercice: p.repriseExercice,
  cumulAnterieur: p.cumulAnterieur,
});
export const extrairePlan = (l: typeof plansAmortissement.$inferSelect): PlanAmortissement => ({ ...ordonner(l), sortieLe: l.sortieLe });

/** Passe en une écriture les dotations de tous les plans pour un exercice terminé. */
export async function passerDotationsDans(tx: Transaction, organizationId: string, exercice: string, aujourdhui: string, userId: string): Promise<{ montant: number; ecriture: string }> {
  if (!/^\d{4}$/.test(exercice)) throw new Error("Exercice invalide.");
  await verrouillerImmobilisations(tx, organizationId);
  if (!exerciceTermine(exercice, aujourdhui)) throw new Error(`L'exercice ${exercice} n'est pas terminé : ses dotations se passent à partir du 1er janvier ${Number(exercice) + 1}.`);
  await exigerExerciceOuvert(tx, organizationId, exercice);
  const [deja] = await tx.select({ id: dotationsAmortissement.id }).from(dotationsAmortissement).where(and(eq(dotationsAmortissement.organizationId, organizationId), eq(dotationsAmortissement.exercice, exercice))).limit(1);
  if (deja) throw new Error(`Les dotations de ${exercice} sont déjà passées : annulez-les pour les refaire.`);
  const plans = await tx.select().from(plansAmortissement).where(and(eq(plansAmortissement.organizationId, organizationId), isNull(plansAmortissement.deletedAt)));
  const dotations = plans.flatMap((p) => {
    const montant = dotationDe(p, exercice);
    return montant > 0 && categorieImmobilisationConnue(p.categorie) ? [{ planId: p.id, categorie: p.categorie, montant }] : [];
  });
  if (dotations.length === 0) throw new Error(`Aucun bien à amortir sur ${exercice}.`);
  const piece = await pieceLibre(tx, organizationId, "amortissement", `AMO-${exercice}`);
  const ecriture = await enregistrerEcritureDans(tx, ecritureDotations({ exercice, piece, dotations }), {
    organizationId,
    userId,
    origine: "amortissement",
    pieceId: null,
    exercice,
    dateIso: `${exercice}-12-31`,
  });
  await tx.insert(dotationsAmortissement).values(dotations.map((d) => ({ organizationId, planId: d.planId, exercice, montant: d.montant, ecriture })));
  const montant = dotations.reduce((s, d) => s + d.montant, 0);
  await journaliserImmobilisation(tx, organizationId, userId, "immobilisation.doter", dotations[0].planId, { exercice, montant, biens: dotations.length, ecriture });
  return { montant, ecriture };
}

/** Annule les dotations d'un exercice ouvert : l'écriture est contrepassée au même jour. */
export async function annulerDotationsDans(tx: Transaction, organizationId: string, exercice: string, userId: string): Promise<{ annulation: string }> {
  await verrouillerImmobilisations(tx, organizationId);
  await exigerExerciceOuvert(tx, organizationId, exercice);
  const retirees = await tx
    .delete(dotationsAmortissement)
    .where(and(eq(dotationsAmortissement.organizationId, organizationId), eq(dotationsAmortissement.exercice, exercice)))
    .returning({ planId: dotationsAmortissement.planId, ecriture: dotationsAmortissement.ecriture });
  if (retirees.length === 0) throw new Error(`Aucune dotation passée sur ${exercice}.`);
  const annulation = await contrepasserDans(tx, organizationId, retirees[0].ecriture, { origine: "amortissement", date: `${exercice}-12-31`, motif: "dotations à refaire", pieceId: null }, userId);
  await journaliserImmobilisation(tx, organizationId, userId, "immobilisation.annuler_dotation", retirees[0].planId, { exercice, ecriture: retirees[0].ecriture, annulation });
  return { annulation };
}

/** Une dotation change le résultat : ni après la clôture, ni après l'impôt calculé sur lui. */
export async function exigerExerciceOuvert(tx: Transaction, organizationId: string, exercice: string): Promise<void> {
  if (await exerciceClos(tx, organizationId, exercice)) throw new Error(`L'exercice ${exercice} est clôturé : rouvrez-le d'abord.`);
  const [impot] = await tx
    .select({ id: impotsBenefices.id })
    .from(impotsBenefices)
    .where(and(eq(impotsBenefices.organizationId, organizationId), eq(impotsBenefices.exercice, exercice), isNull(impotsBenefices.deletedAt)));
  if (impot) throw new Error(`L'impôt de ${exercice} est déjà constaté sur ce résultat : annulez-le d'abord.`);
}
