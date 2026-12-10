import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { money, primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { organizations } from "@/db/schema/tenancy";

import { projets } from "./schema";

/**
 * Conditions du marché d'un projet, pour ses situations de travaux : montant
 * HT, retenue de garantie (5 % par défaut), avance de démarrage et son
 * remboursement, TVA (18 %). Une ligne par projet. Elles se figent dès qu'une
 * situation est établie : changer une condition en cours de marché
 * fausserait les cumuls déjà payés.
 */
export const conditionsSituations = pgTable(
  "conditions_situations",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projetId: uuid("projet_id")
      .notNull()
      .references(() => projets.id, { onDelete: "cascade" }),
    montantMarcheHt: money("montant_marche_ht").notNull(),
    tauxRetenueBp: integer("taux_retenue_bp").notNull().default(500),
    avanceDemarrage: money("avance_demarrage").notNull().default(0),
    remboursementDebutBp: integer("remboursement_debut_bp").notNull().default(0),
    remboursementFinBp: integer("remboursement_fin_bp").notNull().default(10_000),
    tauxTvaBp: integer("taux_tva_bp").notNull().default(1_800),
    modifieParUserId: uuid("modifie_par_user_id").notNull(),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("conditions_situations_projet").on(t.organizationId, t.projetId),
    check("conditions_situations_marche", sql`${t.montantMarcheHt} > 0`),
    check("conditions_situations_retenue", sql`${t.tauxRetenueBp} BETWEEN 0 AND 2000`),
    check("conditions_situations_tva", sql`${t.tauxTvaBp} BETWEEN 0 AND 5000`),
    check("conditions_situations_avance", sql`${t.avanceDemarrage} BETWEEN 0 AND ${t.montantMarcheHt}`),
    check(
      "conditions_situations_remboursement",
      sql`${t.remboursementDebutBp} >= 0 AND ${t.remboursementFinBp} <= 10000 AND ${t.remboursementDebutBp} < ${t.remboursementFinBp}`,
    ),
  ],
);

/**
 * Situation de travaux : le cumul HT des travaux exécutés à une date,
 * numérotée `SIT-AAAA-NNNNN` (`document_sequences`, clé `situation_travaux`)
 * et figée. `decompte` garde le calcul complet (cumul, précédent, période)
 * et les conditions du jour : la situation suivante part de ce cumul
 * enregistré, jamais recalculé. Elle ne se modifie pas ; seule la dernière
 * s'annule, avec un motif, et son numéro reste.
 */
export const situationsTravaux = pgTable(
  "situations_travaux",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projetId: uuid("projet_id")
      .notNull()
      .references(() => projets.id),
    numero: text("numero").notNull(),
    /** Situation n° 1, 2, 3… du marché. Une annulée libère son rang. */
    rang: integer("rang").notNull(),
    /** Date à laquelle les travaux sont arrêtés. */
    arreteeAu: date("arretee_au").notNull(),
    cumulTravauxHt: money("cumul_travaux_ht").notNull(),
    netAPayer: money("net_a_payer").notNull(),
    /** `Decompte` et `ConditionsSituation` du jour. */
    decompte: jsonb("decompte").notNull(),
    conditions: jsonb("conditions").notNull(),
    observations: text("observations"),
    creeParUserId: uuid("cree_par_user_id").notNull(),
    annuleeLe: timestamp("annulee_le", { withTimezone: true }),
    motifAnnulation: text("motif_annulation"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("situations_travaux_numero").on(t.organizationId, t.numero),
    uniqueIndex("situations_travaux_rang_actif").on(t.projetId, t.rang).where(sql`${t.annuleeLe} IS NULL AND ${t.deletedAt} IS NULL`),
    index("situations_travaux_projet_idx").on(t.organizationId, t.projetId),
    check("situations_travaux_rang", sql`${t.rang} >= 1`),
    check("situations_travaux_cumul", sql`${t.cumulTravauxHt} > 0`),
    check("situations_travaux_annulation", sql`(${t.annuleeLe} IS NULL) = (${t.motifAnnulation} IS NULL)`),
  ],
);

export type ConditionsSituationsLigne = typeof conditionsSituations.$inferSelect;
export type SituationTravaux = typeof situationsTravaux.$inferSelect;
