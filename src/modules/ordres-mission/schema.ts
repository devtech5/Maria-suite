import { sql } from "drizzle-orm";
import { check, date, index, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { money, primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { organizations } from "@/db/schema/tenancy";
import { attributionsPerdiem, baremesPerdiem } from "@/modules/perdiem/schema";
import { employees, services } from "@/modules/personnes/schema";
import { bonsCaisse } from "@/modules/tresorerie/schema";

import type { ActionOrdre, FraisMission, StatutOrdre, Transport } from "./regles";

/**
 * Ordre de mission : le document qui envoie des collaborateurs en déplacement.
 * Émis par un département, révisé, validé, puis mis en paiement par la
 * comptabilité. Distinct des `missions`, le travail de terrain découpé en
 * étapes et prouvé sur place.
 */
export const ordresMission = pgTable(
  "ordres_mission",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** OM-2026-00001, attribué à la première soumission. */
    numero: text("numero"),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    /** Nom du département au jour de l'émission. */
    departement: text("departement").notNull(),

    objet: text("objet").notNull(),
    destination: text("destination").notNull(),
    depart: date("depart").notNull(),
    retour: date("retour").notNull(),
    transport: text("transport").$type<Transport>().notNull(),
    transportPrecision: text("transport_precision"),
    hebergement: text("hebergement"),
    instructions: text("instructions"),

    /** Ligne du barème, recopiée à la saisie : le barème peut changer, l'ordre validé non. */
    baremeId: uuid("bareme_id").references(() => baremesPerdiem.id, { onDelete: "set null" }),
    baremeLibelle: text("bareme_libelle"),
    montantJournalier: money("montant_journalier"),
    /** Carburant, péage, hébergement… remis par bon de caisse au chef de mission. */
    frais: jsonb("frais").$type<FraisMission[]>().notNull(),
    totalPerdiem: money("total_perdiem").notNull(),
    totalFrais: money("total_frais").notNull(),
    total: money("total").notNull(),

    statut: text("statut").$type<StatutOrdre>().notNull().default("brouillon"),
    creeParUserId: uuid("cree_par_user_id").notNull(),
    soumisParUserId: uuid("soumis_par_user_id"),
    soumisLe: timestamp("soumis_le", { withTimezone: true }),
    reviseParUserId: uuid("revise_par_user_id"),
    reviseLe: timestamp("revise_le", { withTimezone: true }),
    valideParUserId: uuid("valide_par_user_id"),
    valideLe: timestamp("valide_le", { withTimezone: true }),
    regleParUserId: uuid("regle_par_user_id"),
    regleLe: timestamp("regle_le", { withTimezone: true }),
    /** Bon des frais, ouvert à la mise en paiement. */
    bonCaisseId: uuid("bon_caisse_id").references(() => bonsCaisse.id, { onDelete: "set null" }),
    /** Pourquoi il est renvoyé, rejeté ou annulé. */
    motif: text("motif"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("ordres_mission_numero_unique").on(t.organizationId, t.numero),
    check("ordres_mission_statut", sql`${t.statut} IN ('brouillon', 'soumis', 'revise', 'valide', 'regle', 'a_corriger', 'rejete', 'annule')`),
    check("ordres_mission_dates", sql`${t.retour} >= ${t.depart}`),
    check("ordres_mission_total", sql`${t.totalPerdiem} >= 0 AND ${t.totalFrais} >= 0 AND ${t.total} = ${t.totalPerdiem} + ${t.totalFrais}`),
    check("ordres_mission_motive", sql`${t.statut} NOT IN ('a_corriger', 'rejete', 'annule') OR ${t.motif} IS NOT NULL`),
    check("ordres_mission_valide", sql`${t.statut} NOT IN ('valide', 'regle') OR ${t.valideParUserId} IS NOT NULL`),
    index("ordres_mission_statut_idx").on(t.organizationId, t.statut),
    index("ordres_mission_depart_idx").on(t.organizationId, t.depart),
  ],
);

/** Ceux qui partent, du Personnel. Le rang 0 est le chef de mission, à qui les frais sont remis. */
export const missionnairesOrdre = pgTable(
  "missionnaires_ordre",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    ordreId: uuid("ordre_id")
      .notNull()
      .references(() => ordresMission.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    rang: integer("rang").notNull(),
    /** Recopiés de la fiche : l'ordre dit qui il a envoyé, et à quel titre. */
    nom: text("nom").notNull(),
    fonction: text("fonction"),
    perdiemId: uuid("perdiem_id").references(() => attributionsPerdiem.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [unique("missionnaires_ordre_unique").on(t.ordreId, t.employeeId), index("missionnaires_ordre_employe_idx").on(t.organizationId, t.employeeId)],
);

/** Chaque pas du circuit : qui, quand, pour quel montant, et ce qu'il a dit. */
export const etapesOrdreMission = pgTable(
  "etapes_ordre_mission",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    ordreId: uuid("ordre_id")
      .notNull()
      .references(() => ordresMission.id, { onDelete: "cascade" }),
    action: text("action").$type<ActionOrdre | "corriger">().notNull(),
    userId: uuid("user_id").notNull(),
    total: money("total").notNull(),
    commentaire: text("commentaire"),
    ...timestamps,
  },
  (t) => [index("etapes_ordre_mission_idx").on(t.ordreId, t.createdAt)],
);
