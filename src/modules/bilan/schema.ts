import { sql } from "drizzle-orm";
import { check, integer, jsonb, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { organizations } from "@/db/schema/tenancy";

import type { Saisies } from "./regles";

/**
 * Chiffres d'un exercice que l'application ne porte pas en entier, saisis par
 * la direction pour servir de point de comparaison (2026, avant la remise à
 * zéro du 10 décembre). Une case vide reste vide : elle ne vaut pas zéro.
 */
export const bilansReference = pgTable(
  "bilans_reference",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    exercice: integer("exercice").notNull(),
    valeurs: jsonb("valeurs").$type<Saisies>().notNull(),
    /** D'où viennent ces chiffres : « États financiers 2026 », « tableur de la direction ». */
    source: text("source"),
    saisiParUserId: uuid("saisi_par_user_id").notNull(),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("bilans_reference_exercice").on(t.organizationId, t.exercice),
    check("bilans_reference_annee", sql`${t.exercice} BETWEEN 2020 AND 2100`),
  ],
);
