import { sql } from "drizzle-orm";
import { type AnyPgColumn, boolean, check, date, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";
import { employees } from "@/modules/personnes/schema";
import { conges } from "@/modules/presences/schema";

import type { Categorie, ModeExplications, Sanction, Statut } from "./regles";

const instant = (nom: string) => timestamp(nom, { withTimezone: true });
const compte = (nom: string) => uuid(nom).references((): AnyPgColumn => users.id, { onDelete: "set null" });

/**
 * Un dossier : des faits, une personne, au plus une sanction. Du rapport du
 * supérieur à la décision et au recours. Règles dans `./regles.ts`.
 */
export const dossiersDisciplinaires = pgTable(
  "dossiers_disciplinaires",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** DIS-2027-00001. */
    numero: text("numero").notNull(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    /** Poste au jour du rapport : les lettres ne changent pas avec la fiche. */
    poste: text("poste").notNull(),
    statut: text("statut").$type<Statut>().notNull().default("signale"),

    // Le rapport des faits.
    signaleParUserId: uuid("signale_par_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    categorie: text("categorie").$type<Categorie>().notNull(),
    faitsLe: date("faits_le").notNull(),
    lieu: text("lieu"),
    faits: text("faits").notNull(),
    temoins: text("temoins"),
    /** Jour où l'entreprise a connu les faits : la prescription court de là. */
    connuLe: date("connu_le").notNull(),
    sanctionProposee: text("sanction_proposee").$type<Sanction>(),

    // La demande d'explications.
    demandeParUserId: compte("demande_par_user_id"),
    demandeeLe: instant("demandee_le"),
    /** Envoyée par délégation, et non par la direction. */
    demandeDeleguee: boolean("demande_deleguee").notNull().default(false),
    /** Délai de réponse en vigueur à l'envoi. */
    delaiHeures: integer("delai_heures"),
    /** Remise à la personne, contre décharge : le délai court de là. */
    remiseLe: instant("remise_le"),
    explications: text("explications"),
    explicationsMode: text("explications_mode").$type<ModeExplications>(),
    expliqueLe: instant("explique_le"),
    assistePar: text("assiste_par"),

    // La décision.
    decideParUserId: compte("decide_par_user_id"),
    decideLe: instant("decide_le"),
    decisionDeleguee: boolean("decision_deleguee").notNull().default(false),
    sanction: text("sanction").$type<Sanction>(),
    fauteLourde: boolean("faute_lourde").notNull().default(false),
    motifs: text("motifs"),
    miseAPiedDebut: date("mise_a_pied_debut"),
    miseAPiedFin: date("mise_a_pied_fin"),
    /** L'absence non rémunérée posée avec la mise à pied. */
    congeId: uuid("conge_id").references(() => conges.id, { onDelete: "set null" }),
    /** La personne a pris connaissance de la décision. */
    lueLe: instant("lue_le"),
    /** Copie remise à l'inspection du travail. */
    inspectionLe: date("inspection_le"),

    // Le recours et l'annulation.
    recours: text("recours"),
    recoursLe: instant("recours_le"),
    recoursReponse: text("recours_reponse"),
    recoursReponseLe: instant("recours_reponse_le"),
    annuleLe: instant("annule_le"),
    annuleMotif: text("annule_motif"),
    annuleParUserId: compte("annule_par_user_id"),

    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("dossiers_disciplinaires_numero").on(t.organizationId, t.numero),
    index("dossiers_disciplinaires_salarie_idx").on(t.organizationId, t.employeeId, t.createdAt),
    check("dossiers_disciplinaires_statut", sql`${t.statut} IN ('signale', 'demande', 'explique', 'sanctionne', 'classe', 'annule')`),
    check("dossiers_disciplinaires_sanction", sql`${t.sanction} IS NULL OR ${t.sanction} IN ('avertissement', 'mise_a_pied_1', 'mise_a_pied_2', 'licenciement')`),
    // Aucune sanction sans demande d'explications remise, sans motifs, ni sans personne qui décide.
    check(
      "dossiers_disciplinaires_procedure",
      sql`${t.sanction} IS NULL OR (${t.demandeeLe} IS NOT NULL AND ${t.remiseLe} IS NOT NULL AND ${t.motifs} IS NOT NULL AND ${t.decideLe} IS NOT NULL)`,
    ),
    check("dossiers_disciplinaires_mise_a_pied", sql`${t.miseAPiedFin} IS NULL OR ${t.miseAPiedFin} - ${t.miseAPiedDebut} BETWEEN 0 AND 7`),
  ],
);

/** Les pièces jointes au rapport, ou aux explications de la personne. */
export const piecesDiscipline = pgTable(
  "pieces_discipline",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    dossierId: uuid("dossier_id")
      .notNull()
      .references(() => dossiersDisciplinaires.id, { onDelete: "cascade" }),
    cote: text("cote").$type<"rapport" | "salarie">().notNull(),
    nom: text("nom").notNull(),
    /** Clé dans le dépôt. */
    chemin: text("chemin").notNull(),
    typeMime: text("type_mime").notNull(),
    deposeParUserId: compte("depose_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [index("pieces_discipline_dossier_idx").on(t.organizationId, t.dossierId), check("pieces_discipline_cote", sql`${t.cote} IN ('rapport', 'salarie')`)],
);
