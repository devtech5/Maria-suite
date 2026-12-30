import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, pgEnum, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { organizations } from "@/db/schema/tenancy";
import { employees, workers } from "@/modules/personnes/schema";

import type { OptionsColonne } from "./colonnes";
import type { TacheEvaluee } from "./evaluations-regles";
import type { LigneRapport } from "./rapports-regles";

/**
 * Tâches.
 *
 * Une tâche se crée pour soi ou s'attribue à quelqu'un, puis s'exécute :
 * à faire → en cours → terminée. Chaque passage garde son auteur et son heure,
 * et le journal d'activité garde le reste — qui l'a créée, attribuée,
 * réattribuée, rouverte.
 *
 * L'exécutant se choisit dans le Personnel (`employees`), pas dans une liste
 * de comptes ressaisie à part. Celui qui commence et termine dans
 * l'application reste un UTILISATEUR (`assignee_user_id`) : le compte du
 * collaborateur quand il en a un, sinon le créateur, qui suit la tâche pour lui —
 * un magasinier sans compte ne verra jamais l'écran.
 */
export const statutTache = pgEnum("statut_tache", ["a_faire", "en_cours", "terminee", "annulee"]);

/** Priorité. L'ordre de l'enum est celui du tri : `urgente` passe devant. */
export const prioriteTache = pgEnum("priorite_tache", ["basse", "normale", "haute", "urgente"]);

export const taches = pgTable(
  "taches",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),

    /** Numéro séquentiel : TCH-2026-00042. */
    numero: text("numero").notNull(),
    titre: text("titre").notNull(),
    description: text("description"),
    priorite: prioriteTache("priorite").notNull().default("normale"),
    statut: statutTache("statut").notNull().default("a_faire"),
    /** Date limite, sans heure : « pour vendredi ». */
    echeance: date("echeance"),
    /** Premier jour prévu, sans heure : la barre du Gantt part de là. Facultatif. */
    dateDebut: date("date_debut"),
    /** Heures prévues, chaque jour de la période : la tâche occupe alors ce créneau au planning commun. */
    heureDebut: text("heure_debut"),
    heureFin: text("heure_fin"),

    /** Tâche répétée dont celle-ci est une occurrence. */
    recurrenceId: uuid("recurrence_id"),
    creeParUserId: uuid("cree_par_user_id").notNull(),
    /** Qui la fait avancer dans l'application. Égal au créateur pour une tâche personnelle. */
    assigneeUserId: uuid("assignee_user_id").notNull(),
    /** Collaborateur du Personnel à qui la tâche est confiée. Nul : tâche pour soi, ou ancienne tâche. */
    assigneeEmployeId: uuid("assignee_employe_id").references(() => employees.id, { onDelete: "set null" }),
    attribueeLe: timestamp("attribuee_le", { withTimezone: true }).notNull().defaultNow(),

    demarreeLe: timestamp("demarree_le", { withTimezone: true }),
    termineeLe: timestamp("terminee_le", { withTimezone: true }),
    termineeParUserId: uuid("terminee_par_user_id"),
    /** Ce qui a été fait, dit par l'exécutant en terminant. */
    compteRendu: text("compte_rendu"),

    annuleeLe: timestamp("annulee_le", { withTimezone: true }),
    motifAnnulation: text("motif_annulation"),

    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("taches_numero_unique").on(t.organizationId, t.numero),
    check("taches_terminee_datee", sql`${t.statut} <> 'terminee' OR ${t.termineeLe} IS NOT NULL`),
    check("taches_annulation_motivee", sql`${t.statut} <> 'annulee' OR ${t.motifAnnulation} IS NOT NULL`),
    check(
      "taches_heures",
      sql`(${t.heureDebut} IS NULL AND ${t.heureFin} IS NULL) OR (${t.heureDebut} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND ${t.heureFin} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND ${t.heureFin} > ${t.heureDebut})`,
    ),
    check("taches_debut_avant_echeance", sql`${t.dateDebut} IS NULL OR ${t.echeance} IS NULL OR ${t.dateDebut} <= ${t.echeance}`),
    index("taches_assignee_idx").on(t.organizationId, t.assigneeUserId, t.statut),
    // Une échéance ne se crée qu'une fois, même si deux processus passent ensemble.
    uniqueIndex("taches_recurrence_unique").on(t.recurrenceId, t.echeance).where(sql`${t.recurrenceId} IS NOT NULL`),
    index("taches_createur_idx").on(t.organizationId, t.creeParUserId),
  ],
);

/**
 * Tâche qui se répète : la paie de fin de mois, la déclaration de TVA, le
 * contrôle des extincteurs. Le modèle ne s'exécute pas ; à l'approche de
 * chaque échéance, il crée une tâche ordinaire, qui vit ensuite sa vie.
 */
export const tachesRecurrentes = pgTable(
  "taches_recurrentes",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    titre: text("titre").notNull(),
    description: text("description"),
    priorite: prioriteTache("priorite").notNull().default("normale"),
    /** `FREQUENCES` : jour_ouvre, semaine, quinzaine, mois, trimestre, semestre, annee. */
    frequence: text("frequence").notNull(),
    /** Première échéance : elle fixe le jour de la semaine ou du mois. */
    premiereEcheance: date("premiere_echeance").notNull(),
    /** Échéance de la prochaine tâche à créer. */
    prochaineEcheance: date("prochaine_echeance").notNull(),
    /** Dernier jour où la tâche se répète. Nul : sans fin. */
    finLe: date("fin_le"),
    /** Jours d'avance : la tâche apparaît dans la liste tant de jours avant son échéance. */
    avanceJours: integer("avance_jours").notNull().default(0),
    /** À qui elle est confiée. Nul : à son auteur. */
    assigneeEmployeId: uuid("assignee_employe_id").references(() => employees.id, { onDelete: "set null" }),
    /** Vrai si elle était confiée : une fiche effacée ne la rend pas à l'auteur en silence. */
    confiee: boolean("confiee").notNull().default(false),
    creeParUserId: uuid("cree_par_user_id").notNull(),
    actif: boolean("actif").notNull().default(true),
    /** Pourquoi elle s'est arrêtée d'elle-même : la personne a quitté l'entreprise. */
    motifArret: text("motif_arret"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    check("taches_recurrentes_frequence", sql`${t.frequence} IN ('jour_ouvre', 'semaine', 'quinzaine', 'mois', 'trimestre', 'semestre', 'annee')`),
    check("taches_recurrentes_avance", sql`${t.avanceJours} BETWEEN 0 AND 60`),
    check("taches_recurrentes_fin", sql`${t.finLe} IS NULL OR ${t.finLe} >= ${t.premiereEcheance}`),
    index("taches_recurrentes_echeance_idx").on(t.organizationId, t.actif, t.prochaineEcheance),
  ],
);

export type Tache = typeof taches.$inferSelect;
export type StatutTache = Tache["statut"];
export type PrioriteTache = Tache["priorite"];

/**
 * Colonnes personnalisées du tableau des tâches, communes à toute
 * l'entreprise : « Client », « Montant du devis », « Chantier », « Validé »…
 *
 * Le type ne change plus après la création : une valeur saisie comme nombre
 * ne se relit pas comme une étiquette. Retirer une colonne est logique — ses
 * valeurs restent en base, et la trace avec elles.
 */
export const tachesColonnes = pgTable(
  "taches_colonnes",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    libelle: text("libelle").notNull(),
    /** `texte`, `nombre`, `date`, `etiquette`, `case`, `lien` (`TYPES_COLONNE`). */
    type: text("type").notNull(),
    /** Étiquettes et leurs couleurs, unité d'un nombre. */
    options: jsonb("options").$type<OptionsColonne>().notNull().default({}),
    /** Ordre d'affichage, de gauche à droite. */
    rang: integer("rang").notNull().default(0),
    creeParUserId: uuid("cree_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    check("taches_colonnes_type", sql`${t.type} IN ('texte', 'nombre', 'date', 'etiquette', 'case', 'lien')`),
    index("taches_colonnes_rang").on(t.organizationId, t.rang),
  ],
);

/**
 * La valeur d'une colonne pour une tâche, en texte normalisé par
 * `normaliserValeur` : un nombre est un entier écrit en chiffres, une date
 * un jour ISO, une étiquette sa clé, une case « 1 ». Nulle : vidée.
 */
export const tachesValeurs = pgTable(
  "taches_valeurs",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    tacheId: uuid("tache_id")
      .notNull()
      .references(() => taches.id, { onDelete: "cascade" }),
    colonneId: uuid("colonne_id")
      .notNull()
      .references(() => tachesColonnes.id, { onDelete: "cascade" }),
    valeur: text("valeur"),
    modifieParUserId: uuid("modifie_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("taches_valeurs_unique").on(t.tacheId, t.colonneId),
    index("taches_valeurs_org").on(t.organizationId, t.colonneId),
  ],
);

export type ColonneTache = typeof tachesColonnes.$inferSelect;

/**
 * Intervenants d'une tâche : ceux qui y travaillent, en plus du responsable
 * qui la fait avancer. Un collaborateur du Personnel OU un intervenant
 * (manœuvre, tâcheron, chauffeur occasionnel), jamais les deux sur la même
 * ligne — même règle que les missions. Un collaborateur qui a un compte voit
 * la tâche dans sa liste.
 *
 * Retirer quelqu'un est logique : la ligne garde qui l'avait ajouté, et le
 * réajouter la ranime.
 */
export const tachesIntervenants = pgTable(
  "taches_intervenants",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    tacheId: uuid("tache_id")
      .notNull()
      .references(() => taches.id, { onDelete: "cascade" }),
    employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "cascade" }),
    workerId: uuid("worker_id").references(() => workers.id, { onDelete: "cascade" }),
    ajouteParUserId: uuid("ajoute_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    check("taches_intervenants_un_seul", sql`(${t.employeeId} IS NULL) <> (${t.workerId} IS NULL)`),
    uniqueIndex("taches_intervenants_collaborateur").on(t.tacheId, t.employeeId).where(sql`${t.employeeId} IS NOT NULL`),
    uniqueIndex("taches_intervenants_intervenant").on(t.tacheId, t.workerId).where(sql`${t.workerId} IS NOT NULL`),
    index("taches_intervenants_tache").on(t.organizationId, t.tacheId),
  ],
);

/**
 * Sous-tâches : ce qu'il faut faire, précisément, pour mener la tâche à bien.
 * Chacune se coche, peut porter son responsable (collaborateur OU
 * intervenant) et son échéance. Retrait logique.
 */
export const tachesSousTaches = pgTable(
  "taches_sous_taches",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    tacheId: uuid("tache_id")
      .notNull()
      .references(() => taches.id, { onDelete: "cascade" }),
    titre: text("titre").notNull(),
    faite: boolean("faite").notNull().default(false),
    faiteLe: timestamp("faite_le", { withTimezone: true }),
    faiteParUserId: uuid("faite_par_user_id"),
    responsableEmployeId: uuid("responsable_employe_id").references(() => employees.id, { onDelete: "set null" }),
    responsableWorkerId: uuid("responsable_worker_id").references(() => workers.id, { onDelete: "set null" }),
    echeance: date("echeance"),
    rang: integer("rang").notNull().default(0),
    creeParUserId: uuid("cree_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    check("taches_sous_taches_un_responsable", sql`${t.responsableEmployeId} IS NULL OR ${t.responsableWorkerId} IS NULL`),
    check("taches_sous_taches_faite_datee", sql`NOT ${t.faite} OR ${t.faiteLe} IS NOT NULL`),
    index("taches_sous_taches_tache").on(t.organizationId, t.tacheId, t.rang),
  ],
);

/**
 * Mises à jour d'une tâche : le fil où l'équipe dit où elle en est. Texte
 * brut — React l'échappe, rien de saisi n'est interprété. Retrait logique,
 * par son auteur seulement.
 */
export const tachesMessages = pgTable(
  "taches_messages",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    tacheId: uuid("tache_id")
      .notNull()
      .references(() => taches.id, { onDelete: "cascade" }),
    auteurUserId: uuid("auteur_user_id").notNull(),
    corps: text("corps").notNull(),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [index("taches_messages_tache").on(t.organizationId, t.tacheId, t.createdAt)],
);

/**
 * Fichiers d'une tâche. Le fichier vit dans le dépôt (`src/lib/stockage`),
 * sous `<entreprise>/<id>.<ext>` ; seule sa clé est ici. Ouvert par URL
 * signée, jamais par un lien direct.
 */
export const tachesFichiers = pgTable(
  "taches_fichiers",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    tacheId: uuid("tache_id")
      .notNull()
      .references(() => taches.id, { onDelete: "cascade" }),
    nomFichier: text("nom_fichier").notNull(),
    typeMime: text("type_mime").notNull(),
    /** Octets : un entier. */
    taille: integer("taille").notNull(),
    chemin: text("chemin").notNull(),
    deposeParUserId: uuid("depose_par_user_id").notNull(),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [check("taches_fichiers_taille", sql`${t.taille} > 0`), index("taches_fichiers_tache").on(t.organizationId, t.tacheId)],
);

/**
 * Rapport journalier des tâches : UN rapport par compte et par jour. Le
 * collaborateur dit ce qu'il a fait sur ses tâches (`lignes`, JSON relu par
 * `lireLignes`), ce qui bloque et ce qu'il prévoit demain, puis le soumet ;
 * son supérieur de l'organigramme, ou qui suit les rapports, le valide ou le
 * renvoie avec un motif. Validé, il ne bouge plus. Numéro `RJT-AAAA-NNNNN`
 * attribué à la première soumission. Règles dans `./rapports-regles.ts`.
 */
export const rapportsJournaliers = pgTable(
  "rapports_journaliers",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** Nul tant que le rapport n'a jamais été soumis. */
    numero: text("numero"),
    userId: uuid("user_id").notNull(),
    /** La fiche du Personnel de l'auteur, quand il en a une : service, poste, supérieur. */
    employeeId: uuid("employee_id").references(() => employees.id, { onDelete: "set null" }),
    jour: date("jour").notNull(),
    lignes: jsonb("lignes").$type<LigneRapport[]>().notNull().default(sql`'[]'::jsonb`),
    /** Somme des minutes des lignes, gardée pour les totaux. */
    minutes: integer("minutes").notNull().default(0),
    difficultes: text("difficultes"),
    prevuDemain: text("prevu_demain"),
    /** `brouillon`, `soumis`, `valide`, `a_reprendre`. */
    statut: text("statut").notNull().default("brouillon"),
    soumisLe: timestamp("soumis_le", { withTimezone: true }),
    examineParUserId: uuid("examine_par_user_id"),
    examineLe: timestamp("examine_le", { withTimezone: true }),
    /** Motif d'un renvoi, ou mot du responsable à la validation. */
    commentaire: text("commentaire"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("rapports_journaliers_jour_unique").on(t.organizationId, t.userId, t.jour).where(sql`${t.deletedAt} IS NULL`),
    uniqueIndex("rapports_journaliers_numero_unique").on(t.organizationId, t.numero).where(sql`${t.numero} IS NOT NULL`),
    index("rapports_journaliers_jour_idx").on(t.organizationId, t.jour),
    check("rapports_journaliers_statut", sql`${t.statut} in ('brouillon', 'soumis', 'valide', 'a_reprendre')`),
    check("rapports_journaliers_minutes", sql`${t.minutes} BETWEEN 0 AND 1440`),
    check("rapports_journaliers_soumis_numerote", sql`${t.statut} = 'brouillon' OR (${t.numero} IS NOT NULL AND ${t.soumisLe} IS NOT NULL)`),
    check("rapports_journaliers_renvoi_motive", sql`${t.statut} <> 'a_reprendre' OR ${t.commentaire} IS NOT NULL`),
    check("rapports_journaliers_validation", sql`${t.statut} <> 'valide' OR (${t.examineParUserId} IS NOT NULL AND ${t.examineLe} IS NOT NULL)`),
  ],
);

export type RapportJournalier = typeof rapportsJournaliers.$inferSelect;

/**
 * Rappels envoyés : un par compte, par jour et par genre (`rappel` à 17 h 30
 * à qui n'a rien soumis, `semaine` le vendredi soir à qui suit les rapports).
 * L'index unique fait partir chacun une seule fois, quel que soit le nombre
 * de processus.
 */
export const rapportsJournaliersRappels = pgTable(
  "rapports_journaliers_rappels",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    jour: date("jour").notNull(),
    genre: text("genre").notNull(),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("rapports_journaliers_rappels_unique").on(t.organizationId, t.userId, t.jour, t.genre),
    check("rapports_journaliers_rappels_genre", sql`${t.genre} in ('rappel', 'semaine')`),
  ],
);

/**
 * Évaluation d'un collaborateur sur ses tâches, pour une période. Ses chiffres
 * sont FIGÉS à chaque calcul (`taches_detail`, compteurs, taux, note) : une
 * tâche rouverte plus tard ne change pas une évaluation publiée. Brouillon
 * tant que la direction la travaille ; publiée, le collaborateur la voit et
 * elle ne bouge plus. Numéro `EVA-AAAA-NNNNN`. Notes en DIXIÈMES sur 20,
 * pourcentages entiers. Règles dans `./evaluations-regles.ts`.
 */
export const evaluationsCollaborateurs = pgTable(
  "evaluations_collaborateurs",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    numero: text("numero").notNull(),
    employeeId: uuid("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    /** Le compte du collaborateur au moment de l'évaluation : c'est lui qui la lit. */
    userId: uuid("user_id"),
    periodeDebut: date("periode_debut").notNull(),
    periodeFin: date("periode_fin").notNull(),
    /** `brouillon`, `publiee`. */
    statut: text("statut").notNull().default("brouillon"),
    /** Jour du dernier calcul : les tâches pas encore échues à ce jour ne comptent pas. */
    calculeAu: date("calcule_au").notNull(),
    tachesDetail: jsonb("taches_detail").$type<TacheEvaluee[]>().notNull().default(sql`'[]'::jsonb`),
    tachesComptees: integer("taches_comptees").notNull().default(0),
    tachesTerminees: integer("taches_terminees").notNull().default(0),
    tachesATemps: integer("taches_a_temps").notNull().default(0),
    tauxRealisation: integer("taux_realisation").notNull().default(0),
    tauxPonctualite: integer("taux_ponctualite"),
    noteTaches: integer("note_taches"),
    /** Appréciation de la direction, sur 20 en dixièmes. Facultative. */
    noteAppreciation: integer("note_appreciation"),
    noteFinale: integer("note_finale"),
    /** Règles en vigueur au calcul : une fiche publiée garde les siennes quand elles changent. */
    partTaches: integer("part_taches").notNull().default(70),
    creditRetard: integer("credit_retard").notNull().default(75),
    commentaire: text("commentaire"),
    evalueParUserId: uuid("evalue_par_user_id").notNull(),
    publieeLe: timestamp("publiee_le", { withTimezone: true }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("evaluations_collaborateurs_numero_unique").on(t.organizationId, t.numero),
    index("evaluations_collaborateurs_employe_idx").on(t.organizationId, t.employeeId, t.periodeDebut),
    index("evaluations_collaborateurs_compte_idx").on(t.organizationId, t.userId),
    check("evaluations_collaborateurs_statut", sql`${t.statut} in ('brouillon', 'publiee')`),
    check("evaluations_collaborateurs_periode", sql`${t.periodeDebut} <= ${t.periodeFin}`),
    check("evaluations_collaborateurs_taux", sql`${t.tauxRealisation} BETWEEN 0 AND 100 AND (${t.tauxPonctualite} IS NULL OR ${t.tauxPonctualite} BETWEEN 0 AND 100)`),
    check(
      "evaluations_collaborateurs_notes",
      sql`(${t.noteTaches} IS NULL OR ${t.noteTaches} BETWEEN 0 AND 200) AND (${t.noteAppreciation} IS NULL OR ${t.noteAppreciation} BETWEEN 0 AND 200) AND (${t.noteFinale} IS NULL OR ${t.noteFinale} BETWEEN 0 AND 200)`,
    ),
    check("evaluations_collaborateurs_publiee_datee", sql`${t.statut} <> 'publiee' OR ${t.publieeLe} IS NOT NULL`),
  ],
);

export type EvaluationCollaborateur = typeof evaluationsCollaborateurs.$inferSelect;
