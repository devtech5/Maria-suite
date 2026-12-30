import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { organizations } from "@/db/schema/tenancy";
import { piecesCommerciales } from "@/modules/facturation/schema";

/**
 * Raccordement à la facture normalisée électronique (FNE) de la DGI de Côte
 * d'Ivoire. Une ligne par entreprise ; absente ou inactive, l'application
 * facture comme avant et rien ne part à la DGI.
 */
export const reglagesFne = pgTable(
  "reglages_fne",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    actif: boolean("actif").notNull().default(false),
    /** `test` : la plateforme d'essai de la DGI, sans valeur fiscale ; `production` : l'adresse remise après validation. */
    environnement: text("environnement").notNull().default("test"),
    adresseProduction: text("adresse_production"),
    /** Clés de l'espace FNE, une par plateforme, chiffrées (`src/lib/chiffrement.ts`) : jamais rendues au navigateur. */
    cleTestChiffre: text("cle_test_chiffre"),
    cleProductionChiffre: text("cle_production_chiffre"),
    etablissement: text("etablissement").notNull().default(""),
    pointDeVente: text("point_de_vente").notNull().default(""),
    /** RNI, RSI, RME ou TEE : seuls les deux premiers facturent la TVA. */
    regime: text("regime").notNull().default("RNI"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("reglages_fne_unique").on(t.organizationId),
    check("reglages_fne_environnement", sql`${t.environnement} IN ('test', 'production')`),
    check("reglages_fne_regime", sql`${t.regime} IN ('RNI', 'RSI', 'RME', 'TEE')`),
  ],
);

/**
 * `incertaine` : la DGI n'a pas répondu, ou de façon illisible, APRÈS l'envoi.
 * La facture a pu être certifiée ; la renvoyer d'office en créerait deux.
 */
export const statutCertification = pgEnum("statut_certification_fne", ["en_cours", "certifiee", "echec", "incertaine"]);

/** Certification d'une facture ou d'un avoir, une par pièce et par plateforme. */
export const certificationsFne = pgTable(
  "certifications_fne",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    pieceId: uuid("piece_id")
      .notNull()
      .references(() => piecesCommerciales.id, { onDelete: "restrict" }),
    environnement: text("environnement").notNull(),
    statut: statutCertification("statut").notNull(),
    /** Numéro donné par la DGI : NCC, année et rang. */
    reference: text("reference"),
    /** Contenu du code QR, tel que reçu. */
    jeton: text("jeton"),
    /** Identifiant de la facture à la DGI : un avoir s'y rattache. */
    fneId: text("fne_id"),
    /** Articles de la DGI, dans l'ordre de nos lignes : un avoir les cite. */
    articles: jsonb("articles").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    soldeStickers: integer("solde_stickers"),
    erreur: text("erreur"),
    envoyeeLe: timestamp("envoyee_le", { withTimezone: true }).notNull().defaultNow(),
    certifieeLe: timestamp("certifiee_le", { withTimezone: true }),
    userId: uuid("user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("certifications_fne_piece_unique").on(t.pieceId, t.environnement),
    index("certifications_fne_org_idx").on(t.organizationId, t.statut),
    check("certifications_fne_environnement", sql`${t.environnement} IN ('test', 'production')`),
    check("certifications_fne_reference", sql`${t.statut} <> 'certifiee' OR (${t.reference} IS NOT NULL AND ${t.jeton} IS NOT NULL)`),
  ],
);
