import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { money, primaryId, quantity, rowVersion, timestamps } from "@/db/schema/_shared";
import { organizations } from "@/db/schema/tenancy";

import { depenses, projets } from "./schema";

const LOTS_SQL = sql.raw(
  "('installation', 'terrassement', 'fondations', 'gros_oeuvre', 'charpente_couverture', 'etancheite', 'enduits', 'menuiserie', " +
    "'plomberie', 'electricite', 'revetements', 'faux_plafonds', 'peinture', 'vrd', 'divers')",
);
const UNITES_SQL = sql.raw("('m3', 'm2', 'ml', 'kg', 't', 'u', 'ens', 'ff')");

/**
 * Bibliothèque d'ouvrages de l'entreprise : chaque prix unitaire réutilisable
 * d'un DQE (« Béton armé dosé à 350 kg pour poteaux, le m³ »), avec son
 * déboursé sec par unité — matériaux, main-d'œuvre, matériel — et le
 * coefficient de vente qui en tire le prix proposé. Le prix retenu
 * (`prix_unitaire`) peut s'en écarter : c'est celui que le DQE reprend.
 *
 * Un ouvrage ne se supprime pas, il se désactive : les DQE qui l'ont repris
 * gardent leur copie de la désignation et des prix.
 */
export const ouvrages = pgTable(
  "ouvrages",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    lot: text("lot").notNull(),
    designation: text("designation").notNull(),
    unite: text("unite").notNull(),
    /** Déboursé sec par unité, en francs. */
    materiaux: money("materiaux").notNull().default(0),
    mainOeuvre: money("main_oeuvre").notNull().default(0),
    materiel: money("materiel").notNull().default(0),
    /** Coefficient de vente en points de base : 13 000 = × 1,30. */
    coefficientBp: integer("coefficient_bp").notNull().default(13_000),
    /** Prix de vente unitaire HT retenu. */
    prixUnitaire: money("prix_unitaire").notNull(),
    description: text("description"),
    actif: boolean("actif").notNull().default(true),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("ouvrages_code_unique").on(t.organizationId, t.code).where(sql`${t.deletedAt} IS NULL`),
    index("ouvrages_lot_idx").on(t.organizationId, t.lot, t.actif),
    check("ouvrages_lot", sql`${t.lot} IN ${LOTS_SQL}`),
    check("ouvrages_unite", sql`${t.unite} IN ${UNITES_SQL}`),
    check("ouvrages_designation", sql`length(${t.designation}) BETWEEN 3 AND 300`),
    check("ouvrages_montants", sql`${t.materiaux} >= 0 AND ${t.mainOeuvre} >= 0 AND ${t.materiel} >= 0 AND ${t.prixUnitaire} > 0`),
    check("ouvrages_coefficient", sql`${t.coefficientBp} BETWEEN 10000 AND 30000`),
  ],
);

/**
 * Postes du DQE d'un chantier. Désignation, unité et prix sont COPIÉS de
 * l'ouvrage au moment de l'ajout : changer la bibliothèque demain ne réécrit
 * pas le DQE remis au client hier. Quantité en millièmes d'unité.
 */
export const postesDqe = pgTable(
  "postes_dqe",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projetId: uuid("projet_id")
      .notNull()
      .references(() => projets.id, { onDelete: "cascade" }),
    lot: text("lot").notNull(),
    /** Ordre dans le lot : le suivant prend le plus grand + 1. */
    rang: integer("rang").notNull(),
    ouvrageId: uuid("ouvrage_id").references(() => ouvrages.id, { onDelete: "set null" }),
    code: text("code"),
    designation: text("designation").notNull(),
    unite: text("unite").notNull(),
    quantiteMilliemes: quantity("quantite_milliemes").notNull(),
    prixUnitaire: money("prix_unitaire").notNull(),
    /** Déboursé sec par unité, repris de l'ouvrage ; 0 pour un poste libre. */
    debourseUnitaire: money("debourse_unitaire").notNull().default(0),
    creeParUserId: uuid("cree_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    index("postes_dqe_projet_idx").on(t.organizationId, t.projetId, t.lot, t.rang),
    check("postes_dqe_lot", sql`${t.lot} IN ${LOTS_SQL}`),
    check("postes_dqe_unite", sql`${t.unite} IN ${UNITES_SQL}`),
    check("postes_dqe_designation", sql`length(${t.designation}) BETWEEN 2 AND 300`),
    check("postes_dqe_montants", sql`${t.quantiteMilliemes} >= 0 AND ${t.prixUnitaire} >= 0 AND ${t.debourseUnitaire} >= 0`),
  ],
);

export type Ouvrage = typeof ouvrages.$inferSelect;
export type LignePosteDqe = typeof postesDqe.$inferSelect;

/**
 * Rattachement d'une dépense de projet à un poste du DQE : c'est ce qui
 * confronte ce que le poste coûte vraiment à son déboursé prévu. Une dépense
 * se rattache à un poste au plus ; sans ligne ici, elle est « hors DQE ».
 * Table à part plutôt qu'une colonne de `depenses` : le circuit de la
 * dépense (demande, approbation, paiement, écriture) n'en dépend pas.
 */
export const depensesPostesDqe = pgTable(
  "depenses_postes_dqe",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    depenseId: uuid("depense_id")
      .notNull()
      .references(() => depenses.id, { onDelete: "cascade" }),
    posteId: uuid("poste_id")
      .notNull()
      .references(() => postesDqe.id, { onDelete: "cascade" }),
    rattacheeParUserId: uuid("rattachee_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [uniqueIndex("depenses_postes_dqe_depense").on(t.depenseId), index("depenses_postes_dqe_poste_idx").on(t.organizationId, t.posteId)],
);
