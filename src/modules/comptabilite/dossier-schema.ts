import { sql } from "drizzle-orm";
import { check, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { organizations } from "@/db/schema/tenancy";

import type { ContenuDossier } from "./dossier-regles";

/**
 * Dossier financier d'un mois remis à la direction.
 *
 * Tant qu'il n'est pas transmis, ses états se calculent à l'ouverture et seule
 * la note est enregistrée. La transmission fige les états dans `contenu` : la
 * direction relit ce qu'elle a reçu, même si une écriture est passée depuis.
 */
export const dossiersMensuels = pgTable(
  "dossiers_mensuels",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** `AAAA-MM`. */
    mois: text("mois").notNull(),
    note: text("note").notNull().default(""),
    contenu: jsonb("contenu").$type<ContenuDossier>(),
    transmisLe: timestamp("transmis_le", { withTimezone: true }),
    transmisParUserId: uuid("transmis_par_user_id"),
    transmisParNom: text("transmis_par_nom"),
    /** Dernière relance du comptable dans la cloche. */
    rappeleLe: timestamp("rappele_le", { withTimezone: true }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("dossiers_mensuels_mois").on(t.organizationId, t.mois),
    check("dossiers_mensuels_mois_valide", sql`${t.mois} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    check("dossiers_mensuels_fige", sql`${t.transmisLe} IS NULL OR ${t.contenu} IS NOT NULL`),
  ],
);
