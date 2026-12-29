import { sql } from "drizzle-orm";
import { check, date, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { money, primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";
import { commerciaux } from "@/modules/commerciaux/schema";
import { piecesCommerciales } from "@/modules/facturation/schema";
import { projets } from "@/modules/projets/schema";
import { prospects } from "@/modules/prospection/schema";
import { tiers } from "@/modules/tiers/schema";

/**
 * Relation client : les AFFAIRES (opportunités) suivies d'étape en étape
 * jusqu'à gagnée ou perdue, et les ÉCHANGES notés sur la fiche d'un client
 * (visite, appel, WhatsApp…), réalisés ou planifiés comme rappel de suivi.
 * Règles dans `./regles.ts`.
 */
export const affaires = pgTable(
  "affaires",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** `AFF-2026-00042`, attribué à la création. */
    numero: text("numero").notNull(),
    titre: text("titre").notNull(),
    /** Le client ; nul tant que l'affaire porte sur un prospect pas encore client. */
    tiersId: uuid("tiers_id").references(() => tiers.id, { onDelete: "restrict" }),
    /** Le prospect d'origine ; à sa conversion, `tiers_id` se renseigne. */
    prospectId: uuid("prospect_id").references(() => prospects.id, { onDelete: "set null" }),
    commercialId: uuid("commercial_id").references(() => commerciaux.id, { onDelete: "set null" }),
    /** Montant espéré, en francs. */
    montant: money("montant").notNull().default(0),
    /** Chance de signer, en pourcentage entier. */
    probabilite: integer("probabilite").notNull().default(20),
    etape: text("etape").notNull().default("decouverte"),
    dateCloturePrevue: date("date_cloture_prevue"),
    /** Le devis remis pour cette affaire. */
    devisId: uuid("devis_id").references(() => piecesCommerciales.id, { onDelete: "set null" }),
    motifPerte: text("motif_perte"),
    /** Gagnée ou perdue : quand. */
    closeLe: timestamp("close_le", { withTimezone: true }),
    notes: text("notes"),
    creePar: uuid("cree_par").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("affaires_numero_unique").on(t.organizationId, t.numero),
    index("affaires_org_etape_idx").on(t.organizationId, t.etape),
    index("affaires_tiers_idx").on(t.organizationId, t.tiersId),
    check("affaires_montant", sql`${t.montant} >= 0`),
    check("affaires_probabilite", sql`${t.probabilite} >= 0 AND ${t.probabilite} <= 100`),
    check("affaires_etape", sql`${t.etape} in ('decouverte', 'proposition', 'negociation', 'gagnee', 'perdue')`),
    check("affaires_qui", sql`${t.tiersId} IS NOT NULL OR ${t.prospectId} IS NOT NULL`),
    check("affaires_perdue", sql`${t.etape} <> 'perdue' OR ${t.motifPerte} IS NOT NULL`),
  ],
);

export const echangesClients = pgTable(
  "echanges_clients",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** Le client, ou l'architecte, le bureau d'études déjà au fichier. Nul : rencontre notée au journal d'activité, sans fiche. */
    tiersId: uuid("tiers_id").references(() => tiers.id, { onDelete: "cascade" }),
    /** Chantier repéré visité (`activite-commerciale/schema.ts`, sans clé étrangère : ce schéma importe celui-ci). */
    repereId: uuid("repere_id"),
    /** Chantier en cours de l'entreprise, visité pour la satisfaction du client et les besoins additionnels. */
    projetId: uuid("projet_id").references(() => projets.id, { onDelete: "cascade" }),
    /** Qui a été rencontré, et son métier (`METIERS_BTP`), quand il n'a pas de fiche ou pour préciser la personne. */
    interlocuteur: text("interlocuteur"),
    metierInterlocuteur: text("metier_interlocuteur"),
    affaireId: uuid("affaire_id").references(() => affaires.id, { onDelete: "set null" }),
    /** Jour de l'échange ; pour un suivi planifié, le jour où le faire. */
    dateEchange: date("date_echange").notNull(),
    heure: text("heure"),
    canal: text("canal").notNull(),
    objet: text("objet").notNull(),
    statut: text("statut").notNull().default("realisee"),
    compteRendu: text("compte_rendu"),
    /** Qui doit faire le suivi planifié ; il reçoit le rappel. */
    responsableUserId: uuid("responsable_user_id").references(() => users.id, { onDelete: "set null" }),
    /** Rappel posé dans la cloche, une seule fois. */
    rappelLe: timestamp("rappel_le", { withTimezone: true }),
    realiseeLe: timestamp("realisee_le", { withTimezone: true }),
    realiseePar: uuid("realisee_par").references(() => users.id, { onDelete: "set null" }),
    creePar: uuid("cree_par").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    index("echanges_clients_tiers_idx").on(t.organizationId, t.tiersId, t.dateEchange),
    index("echanges_clients_statut_idx").on(t.organizationId, t.statut, t.dateEchange),
    check("echanges_clients_avec_qui", sql`${t.tiersId} IS NOT NULL OR ${t.repereId} IS NOT NULL OR ${t.projetId} IS NOT NULL OR ${t.interlocuteur} IS NOT NULL`),
    index("echanges_clients_fait_par_idx").on(t.organizationId, t.realiseePar, t.dateEchange),
    check("echanges_clients_canal", sql`${t.canal} in ('visite', 'appel', 'whatsapp', 'email', 'rendez_vous', 'demonstration', 'visite_chantier', 'salon')`),
    check("echanges_clients_statut", sql`${t.statut} in ('prevue', 'realisee', 'annulee')`),
    check("echanges_clients_heure", sql`${t.heure} IS NULL OR ${t.heure} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
    check("echanges_clients_realisee", sql`${t.statut} <> 'realisee' OR ${t.compteRendu} IS NOT NULL`),
  ],
);

export type Affaire = typeof affaires.$inferSelect;
export type EchangeClient = typeof echangesClients.$inferSelect;
