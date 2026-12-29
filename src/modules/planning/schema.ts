import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";
import { services } from "@/modules/personnes/schema";
import { projets } from "@/modules/projets/schema";
import { taches } from "@/modules/taches/schema";

import type { LigneProgramme } from "./agenda-regles";
import type { LignePlanning } from "./departement-regles";

/**
 * Planning : où en est chacun, et quand il est joignable.
 *
 * Deux natures de données, jamais confondues :
 *
 *   · les HORAIRES HABITUELS — « disponible du lundi au vendredi, 8 h à
 *     12 h et 14 h à 18 h ». Ils disent quand on peut compter sur quelqu'un
 *     tant que rien d'autre n'est déclaré ;
 *   · les CRÉNEAUX — « en mission à Bouaké mardi de 9 h à 17 h », « en
 *     courses jusqu'à 15 h ». Un créneau l'emporte sur les horaires.
 *
 * Le planning appartient à un UTILISATEUR (`users`) : c'est celui qui ouvre
 * l'application qui dit où il est. Un intervenant sans compte reçoit une
 * mission, il ne tient pas de planning.
 */
export const statutPlanning = pgEnum("statut_planning", [
  "disponible",
  "occupe",
  "en_reunion",
  "en_mission",
  "sur_terrain",
  "en_course",
  "en_deplacement",
  "en_pause",
  "teletravail",
  "en_conge",
  "absent",
  "arret_maladie",
  "conge_maternite",
]);

export const creneauxPlanning = pgTable(
  "creneaux_planning",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** À qui appartient le créneau. */
    userId: uuid("user_id").notNull(),
    statut: statutPlanning("statut").notNull(),
    debut: timestamp("debut", { withTimezone: true }).notNull(),
    fin: timestamp("fin", { withTimezone: true }).notNull(),
    /** Où : « Chantier Cocody », « Plateau, siège SGBCI ». */
    lieu: text("lieu"),
    note: text("note"),
    /** Qui l'a saisi : l'intéressé, ou un administrateur pour lui. */
    saisiParUserId: uuid("saisi_par_user_id").notNull(),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    check("creneaux_planning_periode", sql`${t.fin} > ${t.debut}`),
    // Un mois au plus : au-delà, c'est un congé ou un départ, pas un statut.
    // Sauf l'arrêt maladie et le congé de maternité (14 semaines, prolongeables) :
    // six mois au plus. Comparés en texte : une valeur d'énumération ajoutée
    // ne se cite pas dans la transaction qui l'ajoute.
    check(
      "creneaux_planning_duree",
      sql`${t.fin} - ${t.debut} <= interval '31 days' or (${t.statut}::text in ('arret_maladie', 'conge_maternite') and ${t.fin} - ${t.debut} <= interval '183 days')`,
    ),
    index("creneaux_planning_user_idx").on(t.organizationId, t.userId, t.debut),
    index("creneaux_planning_periode_idx").on(t.organizationId, t.debut, t.fin),
  ],
);

export const horairesPlanning = pgTable(
  "horaires_planning",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    /** Jour ISO : 1 = lundi … 7 = dimanche. */
    jour: integer("jour").notNull(),
    /** Minutes depuis minuit, heure de l'entreprise : 8 h 30 = 510. */
    debutMinutes: integer("debut_minutes").notNull(),
    finMinutes: integer("fin_minutes").notNull(),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    check("horaires_planning_jour", sql`${t.jour} BETWEEN 1 AND 7`),
    check("horaires_planning_plage", sql`${t.debutMinutes} >= 0 AND ${t.finMinutes} <= 1440 AND ${t.finMinutes} > ${t.debutMinutes}`),
    index("horaires_planning_user_idx").on(t.organizationId, t.userId, t.jour),
  ],
);

/**
 * À qui est l'agenda que tient l'assistant(e) : une ligne par entreprise.
 * Sans titulaire réglé, c'est le compte de la PDG.
 */
export const reglagesAgenda = pgTable(
  "reglages_agenda",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    titulaireUserId: uuid("titulaire_user_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [unique("reglages_agenda_org").on(t.organizationId)],
);

/**
 * Programme de semaine réutilisable : des lignes par jour.
 *
 *   · portée « direction » : appliqué aux semaines choisies de l'agenda de la
 *     Présidente, il y pose de vrais rendez-vous, qui se déplacent ensuite ;
 *   · portée « equipe » : une SEMAINE TYPE de poste (« Commercial BTP »).
 *     Attribuée à quelqu'un (`semaines_types`), elle se lit au planning sans
 *     rien copier : corriger le modèle corrige toutes les semaines.
 */
export const programmesAgenda = pgTable(
  "programmes_agenda",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    nom: text("nom").notNull(),
    portee: text("portee").notNull().default("direction"),
    lignes: jsonb("lignes").$type<LigneProgramme[]>().notNull().default(sql`'[]'::jsonb`),
    creeParUserId: uuid("cree_par_user_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    check("programmes_agenda_portee", sql`${t.portee} in ('direction', 'equipe')`),
    index("programmes_agenda_org_idx").on(t.organizationId),
  ],
);

/** Qui suit quelle semaine type, et depuis quand. Une seule à la fois par personne. */
export const semainesTypes = pgTable(
  "semaines_types",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    programmeId: uuid("programme_id")
      .notNull()
      .references(() => programmesAgenda.id, { onDelete: "restrict" }),
    debut: date("debut").notNull(),
    /** Dernier jour ; nul tant qu'elle court. */
    fin: date("fin"),
    saisiParUserId: uuid("saisi_par_user_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    check("semaines_types_periode", sql`${t.fin} IS NULL OR ${t.fin} >= ${t.debut}`),
    index("semaines_types_user_idx").on(t.organizationId, t.userId, t.debut),
  ],
);

/**
 * Les rendez-vous de la Présidente. Un imprévu (`urgent`) prend la place de
 * ce qu'il heurte : le rendez-vous touché passe « à replacer » ou se décale,
 * et garde l'imprévu qui l'a déplacé (`deplace_par_id`).
 */
export const evenementsAgenda = pgTable(
  "evenements_agenda",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    titre: text("titre").notNull(),
    genre: text("genre").notNull().default("rendez_vous"),
    /** Sur place, à distance, ou hybride : une salle ET un lien. */
    mode: text("mode").notNull().default("sur_place"),
    debut: timestamp("debut", { withTimezone: true }).notNull(),
    fin: timestamp("fin", { withTimezone: true }).notNull(),
    lieu: text("lieu"),
    lien: text("lien"),
    /** Collaborateurs conviés : le créneau s'inscrit aussi à leur planning. */
    participants: uuid("participants").array().notNull().default(sql`'{}'::uuid[]`),
    /** Personnes extérieures, en clair. */
    invites: text("invites"),
    projetId: uuid("projet_id").references(() => projets.id, { onDelete: "set null" }),
    note: text("note"),
    /** L'équipe voit la Présidente occupée, jamais l'objet ni le lieu. */
    confidentiel: boolean("confidentiel").notNull().default(false),
    urgent: boolean("urgent").notNull().default(false),
    statut: text("statut").notNull().default("prevu"),
    deplaceParId: uuid("deplace_par_id"),
    programmeId: uuid("programme_id").references(() => programmesAgenda.id, { onDelete: "set null" }),
    /** Ligne et jour du programme : l'appliquer deux fois ne double rien. */
    cleProgramme: text("cle_programme"),
    creeParUserId: uuid("cree_par_user_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    check("evenements_agenda_periode", sql`${t.fin} > ${t.debut} AND ${t.fin} - ${t.debut} <= interval '31 days'`),
    check("evenements_agenda_genre", sql`${t.genre} in ('rendez_vous', 'reunion', 'visite', 'deplacement', 'appel', 'dossiers', 'autre')`),
    check("evenements_agenda_mode", sql`${t.mode} in ('sur_place', 'a_distance', 'hybride')`),
    check("evenements_agenda_statut", sql`${t.statut} in ('prevu', 'a_replacer', 'annule')`),
    uniqueIndex("evenements_agenda_programme_unique").on(t.programmeId, t.cleProgramme).where(sql`${t.cleProgramme} IS NOT NULL`),
    index("evenements_agenda_periode_idx").on(t.organizationId, t.debut, t.fin),
  ],
);

/**
 * Le planning qu'un département propose pour un ou plusieurs projets.
 * Validé par la direction, chacune de ses lignes s'inscrit au planning commun.
 */
export const planningsDepartement = pgTable(
  "plannings_departement",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** PLD-2027-00001, attribué à la première proposition. */
    numero: text("numero"),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    departement: text("departement").notNull(),
    titre: text("titre").notNull(),
    debut: date("debut").notNull(),
    fin: date("fin").notNull(),
    projetIds: uuid("projet_ids").array().notNull(),
    lignes: jsonb("lignes").$type<LignePlanning[]>().notNull().default(sql`'[]'::jsonb`),
    statut: text("statut").notNull().default("brouillon"),
    prepareParUserId: uuid("prepare_par_user_id").notNull(),
    proposeParUserId: uuid("propose_par_user_id"),
    decideParUserId: uuid("decide_par_user_id"),
    decideLe: timestamp("decide_le", { withTimezone: true }),
    commentaire: text("commentaire"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("plannings_departement_numero_unique").on(t.organizationId, t.numero),
    check("plannings_departement_statut", sql`${t.statut} in ('brouillon', 'propose', 'valide', 'a_corriger')`),
    check("plannings_departement_periode", sql`${t.fin} >= ${t.debut}`),
    check("plannings_departement_projets", sql`cardinality(${t.projetIds}) > 0`),
    check("plannings_departement_numerote", sql`${t.statut} = 'brouillon' OR ${t.numero} IS NOT NULL`),
    check("plannings_departement_decision", sql`${t.statut} <> 'valide' OR (${t.decideParUserId} IS NOT NULL AND ${t.decideLe} IS NOT NULL)`),
    check("plannings_departement_renvoi_motive", sql`${t.statut} <> 'a_corriger' OR ${t.commentaire} IS NOT NULL`),
    index("plannings_departement_periode_idx").on(t.organizationId, t.statut, t.debut, t.fin),
  ],
);

export type EvenementAgenda = typeof evenementsAgenda.$inferSelect;
export type ProgrammeAgenda = typeof programmesAgenda.$inferSelect;
export type SemaineType = typeof semainesTypes.$inferSelect;
export type PlanningDepartement = typeof planningsDepartement.$inferSelect;
export type CreneauPlanning = typeof creneauxPlanning.$inferSelect;
export type HorairePlanning = typeof horairesPlanning.$inferSelect;
export type StatutPlanning = CreneauPlanning["statut"];

/**
 * Suivi de la Présidente : ce qu'elle décide et ce qui doit être fait. UN
 * registre, trois lectures (réunions, décisions, plan d'action de la semaine),
 * d'après les trois tableaux remis par la direction le 29 décembre 2026.
 */
export const suiviDirection = pgTable(
  "suivi_direction",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    libelle: text("libelle").notNull(),
    /** Jour de la décision, ou premier jour où l'action figure au plan. */
    jour: date("jour").notNull(),
    /** Vrai : figure au tableau des décisions. */
    decision: boolean("decision").notNull().default(true),
    /** Rubrique du plan d'action ; nulle, la ligne n'y figure pas. */
    rubrique: text("rubrique"),
    /** Le rendez-vous de l'agenda d'où elle sort. */
    evenementId: uuid("evenement_id").references(() => evenementsAgenda.id, { onDelete: "set null" }),
    responsableUserId: uuid("responsable_user_id").references(() => users.id, { onDelete: "set null" }),
    /** Un responsable sans compte : un partenaire, un cabinet. */
    responsableNom: text("responsable_nom"),
    echeance: date("echeance"),
    priorite: text("priorite").notNull().default("normale"),
    resultatAttendu: text("resultat_attendu"),
    observation: text("observation"),
    statut: text("statut").notNull().default("en_attente"),
    closeLe: timestamp("close_le", { withTimezone: true }),
    relanceeLe: timestamp("relancee_le", { withTimezone: true }),
    /** La tâche du responsable : terminée, la ligne se lit « Réalisée ». */
    tacheId: uuid("tache_id").references(() => taches.id, { onDelete: "set null" }),
    creeParUserId: uuid("cree_par_user_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    check("suivi_direction_statut", sql`${t.statut} in ('en_attente', 'en_cours', 'realisee', 'bloquee', 'reportee')`),
    check("suivi_direction_close", sql`(${t.statut} = 'realisee') = (${t.closeLe} IS NOT NULL)`),
    check("suivi_direction_priorite", sql`${t.priorite} in ('basse', 'normale', 'haute', 'urgente')`),
    check("suivi_direction_place", sql`${t.decision} OR ${t.rubrique} IS NOT NULL OR ${t.evenementId} IS NOT NULL`),
    index("suivi_direction_jour_idx").on(t.organizationId, t.jour),
    index("suivi_direction_evenement_idx").on(t.evenementId),
  ],
);

export type LigneSuivi = typeof suiviDirection.$inferSelect;
