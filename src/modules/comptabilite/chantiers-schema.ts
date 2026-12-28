import { sql } from "drizzle-orm";
import { check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { money, primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { organizations } from "@/db/schema/tenancy";
import { projets } from "@/modules/projets/schema";

import { SOURCES_IMPUTABLES, POSTES_COUT } from "./chantiers-regles";

const liste = (cles: readonly string[]) => sql.raw(`(${cles.map((c) => `'${c}'`).join(", ")})`);

/**
 * Budget prévisionnel d'un chantier par nature de coût, hors taxes :
 * matériaux, main-d'œuvre, transport… Une ligne par nature. C'est la règle
 * « aucun chantier sans budget » du programme comptable 2027.
 */
export const budgetsChantier = pgTable(
  "budgets_chantier",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projetId: uuid("projet_id")
      .notNull()
      .references(() => projets.id, { onDelete: "cascade" }),
    poste: text("poste").notNull(),
    montantHt: money("montant_ht").notNull(),
    modifieParUserId: uuid("modifie_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("budgets_chantier_poste").on(t.projetId, t.poste),
    index("budgets_chantier_org_idx").on(t.organizationId),
    check("budgets_chantier_poste_connu", sql`${t.poste} IN ${liste(Object.keys(POSTES_COUT))}`),
    check("budgets_chantier_montant", sql`${t.montantHt} >= 0`),
  ],
);

/**
 * Imputation d'une pièce à un chantier : facture fournisseur, bon de caisse,
 * avance justifiée, sortie de stock ou versement d'un client sans facture.
 *
 * Une table à part plutôt qu'une colonne sur chaque pièce : le circuit de la
 * pièce (approbation, écriture, correction) n'en dépend pas, et le montant se
 * relit toujours sur elle — corrigée ou annulée, le chantier suit. Une pièce
 * va à un seul chantier.
 */
export const imputationsChantier = pgTable(
  "imputations_chantier",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projetId: uuid("projet_id")
      .notNull()
      .references(() => projets.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    sourceId: uuid("source_id").notNull(),
    /** Nature de coût ; nulle pour un encaissement, qui n'est pas un coût. */
    poste: text("poste"),
    imputeParUserId: uuid("impute_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("imputations_chantier_source").on(t.organizationId, t.source, t.sourceId),
    index("imputations_chantier_projet_idx").on(t.organizationId, t.projetId),
    check("imputations_chantier_source_connue", sql`${t.source} IN ${liste(Object.keys(SOURCES_IMPUTABLES))}`),
    check("imputations_chantier_poste_connu", sql`${t.poste} IS NULL OR ${t.poste} IN ${liste(Object.keys(POSTES_COUT))}`),
    check("imputations_chantier_poste_requis", sql`(${t.source} = 'encaissement') = (${t.poste} IS NULL)`),
  ],
);
