import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, pgTable, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";

import { primaryId, quantity, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";
import { articles } from "@/modules/catalogue/schema";
import { projets } from "@/modules/projets/schema";
import { depots } from "@/modules/stock/schema";

import type { Etat, Nature, Sens, StatutBon } from "./regles";

const organisation = () =>
  uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });
const compte = (nom: string) => uuid(nom).references(() => users.id, { onDelete: "set null" });

/** Un lieu où se déroule un projet, et son magasin. Le stock se compte dans son dépôt (`mouvements_stock`), nulle part ailleurs. */
export const sitesProjet = pgTable(
  "sites_projet",
  {
    id: primaryId(),
    organizationId: organisation(),
    projetId: uuid("projet_id")
      .notNull()
      .references(() => projets.id, { onDelete: "restrict" }),
    nom: text("nom").notNull(),
    localite: text("localite"),
    depotId: uuid("depot_id")
      .notNull()
      .references(() => depots.id, { onDelete: "restrict" }),
    actif: boolean("actif").notNull().default(true),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [unique("sites_projet_depot_unique").on(t.depotId), index("sites_projet_projet_idx").on(t.organizationId, t.projetId)],
);

/** Qui tient le magasin d'un site. Plusieurs par site, plusieurs sites par personne. */
export const magasiniersSite = pgTable(
  "magasiniers_site",
  {
    id: primaryId(),
    organizationId: organisation(),
    siteId: uuid("site_id")
      .notNull()
      .references(() => sitesProjet.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    affecteParUserId: compte("affecte_par_user_id"),
    ...timestamps,
  },
  (t) => [
    // Une affectation retirée reste en base : on sait qui tenait le magasin, et quand.
    uniqueIndex("magasiniers_site_unique").on(t.siteId, t.userId).where(sql`${t.deletedAt} is null`),
    index("magasiniers_site_user_idx").on(t.organizationId, t.userId),
  ],
);

/** Bon d'entrée (BE-) ou de sortie (BS-). Règles dans `regles.ts`. */
export const bonsMagasin = pgTable(
  "bons_magasin",
  {
    id: primaryId(),
    organizationId: organisation(),
    numero: text("numero").notNull(),
    sens: text("sens").$type<Sens>().notNull(),
    nature: text("nature").$type<Nature>().notNull(),
    siteId: uuid("site_id")
      .notNull()
      .references(() => sitesProjet.id, { onDelete: "restrict" }),
    jour: date("jour").notNull(),
    /** Fournisseur, personne ou équipe, en clair. */
    tiersNom: text("tiers_nom"),
    /** Bordereau de livraison, plaque du camion… */
    reference: text("reference"),
    motif: text("motif"),
    retourPrevu: date("retour_prevu"),
    /** Transfert : l'autre site. */
    autreSiteId: uuid("autre_site_id").references(() => sitesProjet.id, { onDelete: "restrict" }),
    /** Retour : le bon de prêt. Arrivée : le bon d'envoi. */
    bonOrigineId: uuid("bon_origine_id").references((): AnyPgColumn => bonsMagasin.id, { onDelete: "restrict" }),
    statut: text("statut").$type<StatutBon>().notNull().default("a_accepter"),
    etabliParUserId: compte("etabli_par_user_id"),
    decideParUserId: compte("decide_par_user_id"),
    decideLe: timestamp("decide_le", { withTimezone: true }),
    /** Écart constaté, motif du refus ou de l'annulation. */
    decisionNote: text("decision_note"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("bons_magasin_numero_unique").on(t.organizationId, t.numero),
    index("bons_magasin_site_idx").on(t.organizationId, t.siteId, t.statut, t.jour),
    index("bons_magasin_origine_idx").on(t.bonOrigineId),
    check("bons_magasin_statut", sql`${t.statut} in ('a_accepter', 'accepte', 'refuse', 'annule')`),
    check(
      "bons_magasin_nature",
      sql`(${t.sens} = 'entree' and ${t.nature} in ('livraison', 'retour', 'transfert_recu', 'inventaire')) or (${t.sens} = 'sortie' and ${t.nature} in ('chantier', 'pret', 'transfert', 'perte'))`,
    ),
    check("bons_magasin_transfert", sql`(${t.nature} in ('transfert', 'transfert_recu')) = (${t.autreSiteId} is not null) and (${t.autreSiteId} is null or ${t.autreSiteId} <> ${t.siteId})`),
    check("bons_magasin_origine", sql`(${t.nature} in ('retour', 'transfert_recu')) = (${t.bonOrigineId} is not null)`),
    check("bons_magasin_refus_motive", sql`${t.statut} <> 'refuse' or ${t.decisionNote} is not null`),
  ],
);

export const lignesBonMagasin = pgTable(
  "lignes_bon_magasin",
  {
    id: primaryId(),
    organizationId: organisation(),
    bonId: uuid("bon_id")
      .notNull()
      .references(() => bonsMagasin.id, { onDelete: "cascade" }),
    rang: integer("rang").notNull(),
    articleId: uuid("article_id")
      .notNull()
      .references(() => articles.id, { onDelete: "restrict" }),
    /** En millièmes, toujours positive : le sens est celui du bon. */
    quantite: quantity("quantite").notNull(),
    /** Ce qui a vraiment été compté à l'acceptation. */
    quantiteAcceptee: quantity("quantite_acceptee"),
    etat: text("etat").$type<Etat>(),
    observation: text("observation"),
    ...timestamps,
  },
  (t) => [
    unique("lignes_bon_magasin_article_unique").on(t.bonId, t.articleId),
    index("lignes_bon_magasin_article_idx").on(t.organizationId, t.articleId),
    check("lignes_bon_magasin_quantite", sql`${t.quantite} > 0 and (${t.quantiteAcceptee} is null or (${t.quantiteAcceptee} >= 0 and ${t.quantiteAcceptee} <= ${t.quantite}))`),
    check("lignes_bon_magasin_etat", sql`${t.etat} is null or ${t.etat} in ('bon', 'abime', 'hors_service')`),
  ],
);

export type SiteProjet = typeof sitesProjet.$inferSelect;
export type BonMagasin = typeof bonsMagasin.$inferSelect;
