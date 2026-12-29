import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";
import { services } from "@/modules/personnes/schema";

import type { StatutLigne, Urgence } from "./regles";

/** Un formulaire d'expression de besoins : qui demande, pour quoi. Règles dans `./regles.ts`. */
export const expressionsBesoins = pgTable(
  "expressions_besoins",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** EB-2027-00001, attribué à l'envoi. */
    numero: text("numero").notNull(),
    objet: text("objet").notNull(),
    demandeurUserId: uuid("demandeur_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    /** Département du demandeur au jour de l'envoi, en toutes lettres. */
    demandeurService: text("demandeur_service"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("expressions_besoins_numero_unique").on(t.organizationId, t.numero),
    index("expressions_besoins_demandeur_idx").on(t.organizationId, t.demandeurUserId, t.createdAt),
  ],
);

/** Une ligne du formulaire, dans la file du département qui doit y répondre. */
export const lignesBesoin = pgTable(
  "lignes_besoin",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    besoinId: uuid("besoin_id")
      .notNull()
      .references(() => expressionsBesoins.id, { onDelete: "cascade" }),
    rang: integer("rang").notNull(),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    designation: text("designation").notNull(),
    quantite: integer("quantite").notNull(),
    motif: text("motif"),
    urgence: text("urgence").$type<Urgence>().notNull().default("normale"),
    statut: text("statut").$type<StatutLigne>().notNull().default("a_traiter"),
    /** Ce que le département a répondu ; obligatoire pour un refus. */
    reponse: text("reponse"),
    traiteParUserId: uuid("traite_par_user_id").references(() => users.id, { onDelete: "set null" }),
    traiteLe: timestamp("traite_le", { withTimezone: true }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("lignes_besoin_rang_unique").on(t.besoinId, t.rang),
    index("lignes_besoin_file_idx").on(t.organizationId, t.serviceId, t.statut),
    check("lignes_besoin_statut", sql`${t.statut} IN ('a_traiter', 'accepte', 'refuse', 'fourni', 'annule')`),
    check("lignes_besoin_urgence", sql`${t.urgence} IN ('normale', 'haute', 'urgente')`),
    check("lignes_besoin_quantite", sql`${t.quantite} > 0`),
    check("lignes_besoin_refus_motive", sql`${t.statut} <> 'refuse' OR ${t.reponse} IS NOT NULL`),
  ],
);
