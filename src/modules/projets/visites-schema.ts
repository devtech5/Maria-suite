import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, index, integer, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";
import { chantiersReperes } from "@/modules/activite-commerciale/schema";

import { projets } from "./schema";
import type { AvisVisite, DonneesVisite, ModeleVisite, ObjetVisite, PieceSuivie, StatutVisite } from "./visites-regles";

/** Ce qui se lit toujours avec le rapport entier, jamais seul. */
export type ContenuVisite = Pick<DonneesVisite, "presents" | "constats" | "lots" | "travaux" | "photos">;

/**
 * Rapport de visite d'un site ou d'un terrain. Le projet est facultatif : la
 * visite le précède souvent. L'identifiant vient de l'appareil, qui peut
 * l'avoir rédigé sans réseau. Règles dans `./visites-regles.ts`.
 */
export const rapportsVisite = pgTable(
  "rapports_visite",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** `RV-2026-00012`, attribué à la première transmission. */
    numero: text("numero"),
    modele: text("modele").$type<ModeleVisite>().notNull(),
    statut: text("statut").$type<StatutVisite>().notNull().default("brouillon"),
    site: text("site").notNull(),
    lieu: text("lieu"),
    objet: text("objet").$type<ObjetVisite>().notNull(),
    jour: date("jour").notNull(),
    maitreOuvrage: text("maitre_ouvrage"),
    contact: text("contact"),
    projetId: uuid("projet_id").references(() => projets.id, { onDelete: "set null" }),
    repereId: uuid("repere_id").references(() => chantiersReperes.id, { onDelete: "set null" }),
    latitudeMicro: integer("latitude_micro"),
    longitudeMicro: integer("longitude_micro"),
    precisionM: integer("precision_m"),
    contenu: jsonb("contenu").$type<ContenuVisite>().notNull(),
    /** Suivies jusqu'à leur réception, même une fois le rapport validé. */
    pieces: jsonb("pieces").$type<PieceSuivie[]>().notNull().default([]),
    avis: text("avis").$type<AvisVisite>(),
    conclusion: text("conclusion"),
    recommandations: boolean("recommandations").notNull().default(false),
    redigeParUserId: uuid("redige_par_user_id").references(() => users.id, { onDelete: "set null" }),
    /** L'appareil de la dernière saisie : il n'est jamais en conflit avec lui-même quand une réponse s'est perdue. */
    appareil: uuid("appareil"),
    transmisLe: timestamp("transmis_le", { withTimezone: true }),
    reluParUserId: uuid("relu_par_user_id").references(() => users.id, { onDelete: "set null" }),
    reluLe: timestamp("relu_le", { withTimezone: true }),
    /** Mot du relecteur : motif du renvoi, ou remarque à la validation. */
    commentaire: text("commentaire"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("rapports_visite_numero_unique").on(t.organizationId, t.numero),
    index("rapports_visite_org_idx").on(t.organizationId, t.statut, t.jour),
    index("rapports_visite_projet_idx").on(t.projetId),
    check("rapports_visite_modele", sql`${t.modele} in ('court', 'complet')`),
    check("rapports_visite_statut", sql`${t.statut} in ('brouillon', 'transmis', 'a_corriger', 'valide')`),
    check("rapports_visite_objet", sql`${t.objet} in ('expertise', 'terrain', 'suivi', 'autre')`),
    check("rapports_visite_avis", sql`${t.avis} is null or ${t.avis} in ('favorable', 'sous_reserve', 'defavorable')`),
    check("rapports_visite_numerote", sql`${t.statut} = 'brouillon' or (${t.numero} is not null and ${t.transmisLe} is not null)`),
    check("rapports_visite_renvoi_motive", sql`${t.statut} <> 'a_corriger' or ${t.commentaire} is not null`),
  ],
);

/** Le fichier d'une photo. Sa légende, sa place et son numéro se lisent dans le rapport. */
export const photosVisite = pgTable(
  "photos_visite",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    rapportId: uuid("rapport_id")
      .notNull()
      .references(() => rapportsVisite.id, { onDelete: "cascade" }),
    chemin: text("chemin").notNull(),
    tailleOctets: bigint("taille_octets", { mode: "number" }).notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("photos_visite_chemin_unique").on(t.organizationId, t.chemin), index("photos_visite_rapport_idx").on(t.rapportId)],
);

export type RapportVisite = typeof rapportsVisite.$inferSelect;
