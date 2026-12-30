import { isNull, sql } from "drizzle-orm";
import { check, date, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";
import { courriers } from "@/modules/documents/schema";
import { services } from "@/modules/personnes/schema";

import type { ActionCourrier, CanalEnvoi, Priorite, StatutImputation } from "./regles";

/**
 * Un courrier rédigé (`courriers`, module Documents) imputé à un département.
 * Une ligne par département, chacune avance seule. Règles dans `./regles.ts`.
 */
export const imputationsCourrier = pgTable(
  "imputations_courrier",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    courrierId: uuid("courrier_id")
      .notNull()
      .references(() => courriers.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    /** « À l'attention de » : facultatif, sinon tout le département. */
    destinataireUserId: uuid("destinataire_user_id").references(() => users.id, { onDelete: "set null" }),
    instructions: text("instructions"),
    delaiReponse: date("delai_reponse"),
    priorite: text("priorite").$type<Priorite>().notNull().default("normale"),
    statut: text("statut").$type<StatutImputation>().notNull().default("impute"),

    imputeParUserId: uuid("impute_par_user_id").references(() => users.id, { onDelete: "set null" }),
    imputeLe: timestamp("impute_le", { withTimezone: true }).notNull().defaultNow(),
    recuParUserId: uuid("recu_par_user_id").references(() => users.id, { onDelete: "set null" }),
    recuLe: timestamp("recu_le", { withTimezone: true }),
    traiteParUserId: uuid("traite_par_user_id").references(() => users.id, { onDelete: "set null" }),
    traiteLe: timestamp("traite_le", { withTimezone: true }),
    reponse: text("reponse"),
    /** Le courrier par lequel le département a répondu. */
    reponseCourrierId: uuid("reponse_courrier_id").references(() => courriers.id, { onDelete: "set null" }),
    derniereRelanceLe: timestamp("derniere_relance_le", { withTimezone: true }),

    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("imputations_courrier_departement_unique").on(t.courrierId, t.serviceId).where(isNull(t.deletedAt)),
    index("imputations_courrier_file_idx").on(t.organizationId, t.serviceId, t.statut),
    check("imputations_courrier_statut", sql`${t.statut} IN ('impute', 'recu', 'traite')`),
    check("imputations_courrier_priorite", sql`${t.priorite} IN ('normale', 'haute', 'urgente')`),
  ],
);

/** L'histoire de l'examen : qui a soumis, vérifié, validé ou renvoyé, et pourquoi. On y ajoute, on ne corrige pas. */
export const etapesCourrier = pgTable(
  "etapes_courrier",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    courrierId: uuid("courrier_id")
      .notNull()
      .references(() => courriers.id, { onDelete: "cascade" }),
    action: text("action").$type<ActionCourrier>().notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    commentaire: text("commentaire"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    index("etapes_courrier_idx").on(t.organizationId, t.courrierId, t.createdAt),
    check("etapes_courrier_action", sql`${t.action} IN ('soumettre', 'verifier', 'valider', 'renvoyer', 'corriger', 'reprendre')`),
  ],
);

/** Chaque envoi à l'extérieur, réussi ou non : on y ajoute, on ne corrige pas. */
export const envoisCourrier = pgTable(
  "envois_courrier",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    courrierId: uuid("courrier_id")
      .notNull()
      .references(() => courriers.id, { onDelete: "cascade" }),
    canal: text("canal").$type<CanalEnvoi>().notNull(),
    destinataire: text("destinataire").notNull(),
    statut: text("statut").$type<"envoye" | "echec">().notNull(),
    raison: text("raison"),
    envoyeParUserId: uuid("envoye_par_user_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    index("envois_courrier_courrier_idx").on(t.organizationId, t.courrierId),
    check("envois_courrier_canal", sql`${t.canal} IN ('email', 'whatsapp')`),
    check("envois_courrier_statut", sql`${t.statut} IN ('envoye', 'echec')`),
  ],
);
