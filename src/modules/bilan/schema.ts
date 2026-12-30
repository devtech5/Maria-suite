import { sql } from "drizzle-orm";
import { boolean, check, integer, jsonb, pgTable, text, unique, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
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

/**
 * L'accès d'un compte au bilan général, décidé par la PDG. Sans ligne, le rôle
 * décide (`roleVoitBilan`). La décision vaut pour tous, administrateur compris.
 */
export const accesBilan = pgTable(
  "acces_bilan",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ouvert: boolean("ouvert").notNull(),
    decideParUserId: uuid("decide_par_user_id").notNull(),
    ...timestamps,
  },
  (t) => [unique("acces_bilan_compte").on(t.organizationId, t.userId)],
);
