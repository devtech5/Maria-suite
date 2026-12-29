import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { money, primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { organizations } from "@/db/schema/tenancy";
import { services } from "@/modules/personnes/schema";

import type { ActionBudget, LigneBudget, StatutBudget } from "./regles";

/**
 * Budget prévisionnel d'un département (un service du Personnel) pour un
 * exercice : préparé par le département, validé par la direction, puis par la
 * comptabilité. Il prévoit, il n'engage rien : chaque dépense garde son propre
 * circuit d'approbation.
 */
export const budgetsDepartement = pgTable(
  "budgets_departement",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** BUD-2027-00001, attribué à la première soumission. */
    numero: text("numero"),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    /** Nom du département au jour de la préparation. */
    departement: text("departement").notNull(),
    exercice: integer("exercice").notNull(),
    lignes: jsonb("lignes").$type<LigneBudget[]>().notNull(),
    /** Somme des lignes, en francs TTC. */
    total: money("total").notNull(),
    note: text("note"),
    statut: text("statut").$type<StatutBudget>().notNull().default("brouillon"),
    prepareParUserId: uuid("prepare_par_user_id").notNull(),
    soumisParUserId: uuid("soumis_par_user_id"),
    soumisLe: timestamp("soumis_le", { withTimezone: true }),
    directionParUserId: uuid("direction_par_user_id"),
    directionLe: timestamp("direction_le", { withTimezone: true }),
    comptabiliteParUserId: uuid("comptabilite_par_user_id"),
    comptabiliteLe: timestamp("comptabilite_le", { withTimezone: true }),
    /** Pourquoi il est rejeté ou renvoyé. */
    motif: text("motif"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("budgets_departement_numero_unique").on(t.organizationId, t.numero),
    // Un seul budget vivant par département et par exercice ; un budget rejeté laisse la place au suivant.
    uniqueIndex("budgets_departement_vivant")
      .on(t.organizationId, t.serviceId, t.exercice)
      .where(sql`${t.deletedAt} IS NULL AND ${t.statut} <> 'rejete'`),
    check("budgets_departement_statut", sql`${t.statut} IN ('brouillon', 'soumis', 'valide_direction', 'valide', 'a_corriger', 'rejete')`),
    check("budgets_departement_total", sql`${t.total} >= 0`),
    check("budgets_departement_exercice", sql`${t.exercice} BETWEEN 2020 AND 2100`),
    check("budgets_departement_motive", sql`${t.statut} NOT IN ('a_corriger', 'rejete') OR ${t.motif} IS NOT NULL`),
    index("budgets_departement_statut_idx").on(t.organizationId, t.statut),
  ],
);

/** Chaque pas du circuit : qui, quand, pour quel montant, et ce qu'il a dit. */
export const etapesBudget = pgTable(
  "etapes_budget",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    budgetId: uuid("budget_id")
      .notNull()
      .references(() => budgetsDepartement.id, { onDelete: "cascade" }),
    action: text("action").$type<ActionBudget>().notNull(),
    userId: uuid("user_id").notNull(),
    total: money("total").notNull(),
    commentaire: text("commentaire"),
    ...timestamps,
  },
  (t) => [index("etapes_budget_idx").on(t.budgetId, t.createdAt)],
);

/**
 * Rattachement corrigé d'une dépense. Sans ligne ici, une dépense revient au
 * département de qui l'a demandée ; `service_id` nul la sort de tout budget.
 */
export const imputationsBudget = pgTable(
  "imputations_budget",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    sourceId: uuid("source_id").notNull(),
    serviceId: uuid("service_id").references(() => services.id, { onDelete: "restrict" }),
    poste: text("poste").notNull(),
    imputeParUserId: uuid("impute_par_user_id").notNull(),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("imputations_budget_piece").on(t.organizationId, t.source, t.sourceId),
    check("imputations_budget_source", sql`${t.source} IN ('bon_caisse', 'depense', 'avance_justifiee', 'facture_fournisseur')`),
  ],
);
