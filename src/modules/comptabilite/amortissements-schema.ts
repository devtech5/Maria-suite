import { sql } from "drizzle-orm";
import { check, date, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { money, primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { organizations } from "@/db/schema/tenancy";
import { actifs } from "@/modules/actifs/schema";

import { ORDRE_CATEGORIES } from "./amortissements-regles";

/**
 * Plan d'amortissement d'un actif de l'entreprise. La valeur y est recopiée :
 * une fiche du parc corrigée plus tard ne doit pas changer des dotations déjà
 * passées en écriture.
 */
export const plansAmortissement = pgTable(
  "plans_amortissement",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    actifId: uuid("actif_id")
      .notNull()
      .references(() => actifs.id, { onDelete: "restrict" }),
    categorie: text("categorie").notNull(),
    valeur: money("valeur").notNull(),
    valeurResiduelle: money("valeur_residuelle").notNull().default(0),
    miseEnService: date("mise_en_service").notNull(),
    dureeMois: integer("duree_mois").notNull(),
    repriseExercice: text("reprise_exercice"),
    cumulAnterieur: money("cumul_anterieur").notNull().default(0),
    sortieLe: date("sortie_le"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("plans_amortissement_actif").on(t.actifId),
    index("plans_amortissement_org_idx").on(t.organizationId),
    check("plans_amortissement_categorie", sql`${t.categorie} IN ${sql.raw(`(${ORDRE_CATEGORIES.map((c) => `'${c}'`).join(", ")})`)}`),
    check("plans_amortissement_valeurs", sql`${t.valeur} > 0 AND ${t.valeurResiduelle} >= 0 AND ${t.valeurResiduelle} < ${t.valeur} AND ${t.cumulAnterieur} >= 0`),
    check("plans_amortissement_duree", sql`${t.dureeMois} BETWEEN 12 AND 600`),
  ],
);

/** Dotation d'un actif pour un exercice, telle qu'elle est passée en écriture. */
export const dotationsAmortissement = pgTable(
  "dotations_amortissement",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plansAmortissement.id, { onDelete: "restrict" }),
    exercice: text("exercice").notNull(),
    montant: money("montant").notNull(),
    /** Numéro de l'écriture commune à toutes les dotations de l'exercice. */
    ecriture: text("ecriture").notNull(),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("dotations_amortissement_exercice").on(t.planId, t.exercice),
    index("dotations_amortissement_org_idx").on(t.organizationId, t.exercice),
    check("dotations_amortissement_montant", sql`${t.montant} > 0`),
  ],
);
