import { sql } from "drizzle-orm";
import { check, date, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { organizations } from "@/db/schema/tenancy";

/**
 * Obligation que l'application ne calcule pas : patente, DISA, déclaration de
 * résultat. `echeance` est la prochaine à honorer ; la faire avance la date.
 */
export const obligationsFiscales = pgTable(
  "obligations_fiscales",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    libelle: text("libelle").notNull(),
    organisme: text("organisme"),
    periodicite: text("periodicite").notNull(),
    echeance: date("echeance").notNull(),
    /** Jour du mois voulu : un 31 raccourci en février revient au 31 ensuite. */
    jourDuMois: integer("jour_du_mois").notNull(),
    notes: text("notes"),
    /** Dernière échéance honorée ; close quand l'obligation était unique. */
    derniereFaite: date("derniere_faite"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    index("obligations_fiscales_echeance").on(t.organizationId, t.echeance),
    check("obligations_fiscales_periodicite", sql`${t.periodicite} IN ('unique', 'mensuelle', 'trimestrielle', 'annuelle')`),
    check("obligations_fiscales_jour", sql`${t.jourDuMois} BETWEEN 1 AND 31`),
  ],
);

/** Tâche du programme comptable cochée pour un jour, une semaine ou un mois. */
export const programmeComptable = pgTable(
  "programme_comptable",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    tache: text("tache").notNull(),
    periode: text("periode").notNull(),
    faitParUserId: uuid("fait_par_user_id"),
    faitParNom: text("fait_par_nom"),
    ...timestamps,
  },
  (t) => [uniqueIndex("programme_comptable_periode").on(t.organizationId, t.tache, t.periode)],
);

/** Rappels déjà posés dans la cloche : une échéance, un genre, une fois. */
export const rappelsFiscaux = pgTable(
  "rappels_fiscaux",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    echeance: text("echeance").notNull(),
    genre: text("genre").notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("rappels_fiscaux_unique").on(t.organizationId, t.echeance, t.genre), check("rappels_fiscaux_genre", sql`${t.genre} IN ('avant', 'retard')`)],
);
