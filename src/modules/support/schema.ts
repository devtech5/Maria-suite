import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";

import type { Nature, Statut } from "./regles";

/** Chez l'éditeur : les installations clientes qui lui envoient leurs retours. */
export const installationsClientes = pgTable(
  "installations_clientes",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    nom: text("nom").notNull(),
    /** SHA-256 de la clé, montrée une seule fois à sa création. */
    cleHash: text("cle_hash").notNull(),
    actif: boolean("actif").notNull().default(true),
    /** Version que le client fait tourner, à son dernier échange. */
    versionClient: text("version_client"),
    vueLe: timestamp("vue_le", { withTimezone: true }),
    /** Le client a demandé la mise à jour ; nul une fois faite. */
    miseAJourDemandeeLe: timestamp("mise_a_jour_demandee_le", { withTimezone: true }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [unique("installations_clientes_cle_unique").on(t.cleHash), index("installations_clientes_org_idx").on(t.organizationId)],
);

/** Un retour sur l'application. Règles dans `./regles.ts`. */
export const retoursSupport = pgTable(
  "retours_support",
  {
    /** Le même chez le client et chez l'éditeur : un renvoi ne fait pas de doublon. */
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** SUP-2027-00001, donné par l'installation où il a été écrit. */
    numero: text("numero").notNull(),
    /** Client d'où vient le retour ; nul s'il a été écrit ici. */
    installationId: uuid("installation_id").references(() => installationsClientes.id, { onDelete: "restrict" }),
    /** Nul pour un retour reçu d'un client : son auteur n'est pas transmis. */
    auteurUserId: uuid("auteur_user_id").references(() => users.id, { onDelete: "restrict" }),
    nature: text("nature").$type<Nature>().notNull(),
    titre: text("titre").notNull(),
    description: text("description").notNull(),
    ecran: text("ecran"),
    versionApplication: text("version_application"),
    statut: text("statut").$type<Statut>().notNull().default("nouveau"),
    reponse: text("reponse"),
    traiteParUserId: uuid("traite_par_user_id").references(() => users.id, { onDelete: "set null" }),
    traiteLe: timestamp("traite_le", { withTimezone: true }),
    /** Reçu par l'éditeur ; nul tant qu'il attend l'envoi, ou dans une installation non reliée. */
    transmisLe: timestamp("transmis_le", { withTimezone: true }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    index("retours_support_liste_idx").on(t.organizationId, t.createdAt),
    index("retours_support_installation_idx").on(t.installationId, t.updatedAt),
    check("retours_support_nature", sql`${t.nature} IN ('probleme', 'idee', 'avis', 'question')`),
    check("retours_support_statut", sql`${t.statut} IN ('nouveau', 'etudie', 'prevu', 'regle', 'refuse')`),
    check("retours_support_origine", sql`(${t.installationId} IS NULL) <> (${t.auteurUserId} IS NULL)`),
    check("retours_support_refus_motive", sql`${t.statut} <> 'refuse' OR ${t.reponse} IS NOT NULL`),
  ],
);

/** Chez le client : où en est la liaison avec l'éditeur. Une ligne par entreprise. */
export const liaisonsSupport = pgTable("liaisons_support", {
  organizationId: uuid("organization_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  /** Version en service chez l'éditeur, au dernier échange. */
  versionEditeur: text("version_editeur"),
  echangeLe: timestamp("echange_le", { withTimezone: true }),
  /** Dernier échange raté, effacé au suivant qui réussit. */
  erreur: text("erreur"),
  /** Version d'ici au moment de la demande : la demande tombe d'elle-même quand elle change. */
  demandeePour: text("demandee_pour"),
  /** Version d'ici au moment de l'annonce : une seule annonce tant qu'elle ne change pas. */
  annonceePour: text("annoncee_pour"),
});
