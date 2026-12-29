import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { money, primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { organizations } from "@/db/schema/tenancy";

import { postesDqe } from "./dqe-schema";
import { projets } from "./schema";
import { membresProjet } from "./terrain-schema";

/**
 * Planificateur de projet, façon MS Project. Règles et calcul dans
 * `./planificateur-regles.ts` : les dates ne sont PAS en base, elles se
 * calculent des durées et des liens ; seuls y sont le « pas avant le », les
 * dates RÉELLES et la référence figée.
 */

/** Réglages du planning : un par projet, né avec sa première ligne. */
export const planificateurs = pgTable(
  "planificateurs",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projetId: uuid("projet_id")
      .notNull()
      .references(() => projets.id, { onDelete: "cascade" }),
    debut: date("debut").notNull(),
    /** Jours travaillés, 1 = lundi … 7 = dimanche : « 1,2,3,4,5,6 ». */
    joursOuvres: text("jours_ouvres").notNull().default("1,2,3,4,5,6"),
    /** Quand et par qui le planning de référence a été figé. */
    referenceLe: timestamp("reference_le", { withTimezone: true }),
    referenceParUserId: uuid("reference_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [uniqueIndex("planificateurs_projet_unique").on(t.projetId), check("planificateurs_jours", sql`${t.joursOuvres} ~ '^[1-7](,[1-7]){0,6}$'`)],
);

/** Phases, tâches et jalons. Une ligne qui en contient d'autres est une phase. */
export const lignesPlanning = pgTable(
  "lignes_planning",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projetId: uuid("projet_id")
      .notNull()
      .references(() => projets.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    rang: integer("rang").notNull(),
    titre: text("titre").notNull(),
    jalon: boolean("jalon").notNull().default(false),
    duree: integer("duree").notNull().default(1),
    pasAvant: date("pas_avant"),
    avancement: integer("avancement").notNull().default(0),
    debutReel: date("debut_reel"),
    finReelle: date("fin_reelle"),
    /** Montant prévu HT, en francs : il pondère la courbe d'avancement. */
    cout: money("cout"),
    refDebut: date("ref_debut"),
    refFin: date("ref_fin"),
    notes: text("notes"),
    /** Poste du DQE dont la tâche est née. */
    posteId: uuid("poste_id").references(() => postesDqe.id, { onDelete: "set null" }),
    creeParUserId: uuid("cree_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    foreignKey({ name: "lignes_planning_parent_fk", columns: [t.parentId], foreignColumns: [t.id] }).onDelete("cascade"),
    index("lignes_planning_projet_idx").on(t.organizationId, t.projetId, t.parentId, t.rang),
    check("lignes_planning_titre", sql`length(${t.titre}) BETWEEN 2 AND 200`),
    check("lignes_planning_duree", sql`${t.duree} BETWEEN 1 AND 3650`),
    check("lignes_planning_avancement", sql`${t.avancement} BETWEEN 0 AND 100`),
    check("lignes_planning_cout", sql`${t.cout} IS NULL OR ${t.cout} >= 0`),
    // Une fin réelle, c'est 100 %, et réciproquement.
    check("lignes_planning_finie", sql`(${t.avancement} = 100) = (${t.finReelle} IS NOT NULL)`),
    check("lignes_planning_reel", sql`${t.finReelle} IS NULL OR ${t.debutReel} IS NULL OR ${t.debutReel} <= ${t.finReelle}`),
    check("lignes_planning_reference", sql`(${t.refDebut} IS NULL) = (${t.refFin} IS NULL) AND (${t.refDebut} IS NULL OR ${t.refDebut} <= ${t.refFin})`),
  ],
);

/** Dépendances : `fd` fin à début, `dd` début à début, `ff` fin à fin, `df` début à fin. */
export const liensPlanning = pgTable(
  "liens_planning",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projetId: uuid("projet_id")
      .notNull()
      .references(() => projets.id, { onDelete: "cascade" }),
    predecesseurId: uuid("predecesseur_id")
      .notNull()
      .references(() => lignesPlanning.id, { onDelete: "cascade" }),
    successeurId: uuid("successeur_id")
      .notNull()
      .references(() => lignesPlanning.id, { onDelete: "cascade" }),
    type: text("type").notNull().default("fd"),
    /** Jours ouvrés ; négatif : chevauchement. */
    decalage: integer("decalage").notNull().default(0),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("liens_planning_unique").on(t.predecesseurId, t.successeurId),
    index("liens_planning_projet_idx").on(t.organizationId, t.projetId),
    index("liens_planning_successeur_idx").on(t.successeurId),
    check("liens_planning_type", sql`${t.type} IN ('fd', 'dd', 'ff', 'df')`),
    check("liens_planning_decalage", sql`${t.decalage} BETWEEN -730 AND 730`),
    check("liens_planning_soi", sql`${t.predecesseurId} <> ${t.successeurId}`),
  ],
);

/** Qui fait la tâche : un membre de l'équipe du projet, ou un nom libre (équipe, engin, prestataire). */
export const affectationsPlanning = pgTable(
  "affectations_planning",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projetId: uuid("projet_id")
      .notNull()
      .references(() => projets.id, { onDelete: "cascade" }),
    ligneId: uuid("ligne_id")
      .notNull()
      .references(() => lignesPlanning.id, { onDelete: "cascade" }),
    membreId: uuid("membre_id").references(() => membresProjet.id, { onDelete: "cascade" }),
    nom: text("nom"),
    /** Part de son temps, en % : 100 à plein temps. */
    charge: integer("charge").notNull().default(100),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    index("affectations_planning_ligne_idx").on(t.ligneId),
    index("affectations_planning_projet_idx").on(t.organizationId, t.projetId),
    check("affectations_planning_qui", sql`(${t.membreId} IS NULL) <> (${t.nom} IS NULL)`),
    check("affectations_planning_charge", sql`${t.charge} BETWEEN 1 AND 1000`),
  ],
);

/** Avancement global relevé, un par jour : c'est la courbe réelle, telle que saisie. */
export const relevesPlanning = pgTable(
  "releves_planning",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projetId: uuid("projet_id")
      .notNull()
      .references(() => projets.id, { onDelete: "cascade" }),
    jour: date("jour").notNull(),
    avancementBp: integer("avancement_bp").notNull(),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [uniqueIndex("releves_planning_jour_unique").on(t.projetId, t.jour), check("releves_planning_avancement", sql`${t.avancementBp} BETWEEN 0 AND 10000`)],
);
