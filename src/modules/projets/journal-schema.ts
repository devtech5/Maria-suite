import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";
import { pointages, workers } from "@/modules/personnes/schema";

import type { FicheJournal } from "./journal-fiche";
import type { LigneMateriel } from "./journal-regles";
import { projets } from "./schema";

/**
 * Journal de chantier et fiche de suivi des travaux (`modele`) : UNE page de
 * chaque par chantier et par jour. Le chef de
 * chantier (un membre de l'équipe) la rédige, le conducteur de travaux (le
 * superviseur du projet) ou le chef de projet la valide. Validée, elle ne
 * bouge plus : c'est la pièce qu'on ressort en cas de litige sur un délai,
 * une intempérie ou un incident. Règles dans `./journal-regles.ts`.
 */
export const journauxChantier = pgTable(
  "journaux_chantier",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projetId: uuid("projet_id")
      .notNull()
      .references(() => projets.id, { onDelete: "cascade" }),
    /** Jour du chantier, dans le fuseau de l'entreprise. */
    jour: date("jour").notNull(),

    /** `journal` ou `suivi` : deux fiches distinctes, chacune avec son circuit de validation. */
    modele: text("modele").notNull().default("journal"),

    /** `ensoleille`, `nuageux`, `pluie`, `orage`, `vent`. */
    meteo: text("meteo"),
    /** Le chantier s'est arrêté pour intempéries : c'est ce qui justifie un report de délai. */
    arretIntemperies: boolean("arret_intemperies").notNull().default(false),

    /** Effectifs présents : ouvriers, encadrement, sous-traitants. */
    effectifOuvriers: integer("effectif_ouvriers").notNull().default(0),
    effectifEncadrement: integer("effectif_encadrement").notNull().default(0),
    effectifSousTraitants: integer("effectif_sous_traitants").notNull().default(0),

    travauxRealises: text("travaux_realises"),
    /** Avancement global du chantier au soir, en pourcentage entier. */
    avancement: integer("avancement"),

    /** Sécurité : EPI portés par tous ? Nul : non contrôlé. */
    epiConformes: boolean("epi_conformes"),
    securite: text("securite"),

    /** Matériel et matériaux livrés ou consommés dans la journée. */
    materiels: jsonb("materiels").$type<LigneMateriel[]>().notNull().default(sql`'[]'::jsonb`),

    incidents: text("incidents"),
    decisions: text("decisions"),
    observations: text("observations"),

    /**
     * Les rubriques du modèle papier que les colonnes ci-dessus ne portent
     * pas (`journal-fiche.ts`). Nulle : page tenue hors ligne, ou d'avant.
     */
    fiche: jsonb("fiche").$type<FicheJournal>(),

    /** `brouillon`, `soumis`, `valide`, `a_reprendre`. */
    statut: text("statut").notNull().default("brouillon"),
    redigeParUserId: uuid("redige_par_user_id").references(() => users.id, { onDelete: "set null" }),
    soumisLe: timestamp("soumis_le", { withTimezone: true }),
    valideParUserId: uuid("valide_par_user_id").references(() => users.id, { onDelete: "set null" }),
    valideLe: timestamp("valide_le", { withTimezone: true }),
    /** Motif d'un renvoi, ou mot du conducteur de travaux à la validation. */
    commentaire: text("commentaire"),

    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("journaux_chantier_jour_unique").on(t.projetId, t.jour, t.modele).where(sql`${t.deletedAt} IS NULL`),
    index("journaux_chantier_projet_idx").on(t.organizationId, t.projetId, t.jour),
    check("journaux_chantier_modele", sql`${t.modele} in ('journal', 'suivi')`),
    check("journaux_chantier_statut", sql`${t.statut} in ('brouillon', 'soumis', 'valide', 'a_reprendre')`),
    check("journaux_chantier_meteo", sql`${t.meteo} IS NULL OR ${t.meteo} in ('ensoleille', 'nuageux', 'pluie', 'orage', 'vent')`),
    check("journaux_chantier_avancement", sql`${t.avancement} IS NULL OR ${t.avancement} BETWEEN 0 AND 100`),
    check(
      "journaux_chantier_effectifs",
      sql`${t.effectifOuvriers} BETWEEN 0 AND 10000 AND ${t.effectifEncadrement} BETWEEN 0 AND 10000 AND ${t.effectifSousTraitants} BETWEEN 0 AND 10000`,
    ),
    check("journaux_chantier_renvoi_motive", sql`${t.statut} <> 'a_reprendre' OR ${t.commentaire} IS NOT NULL`),
    check("journaux_chantier_validation", sql`${t.statut} <> 'valide' OR (${t.valideParUserId} IS NOT NULL AND ${t.valideLe} IS NOT NULL)`),
  ],
);

/** Photo d'une journée de chantier. Le fichier vit dans le dépôt, la clé ici. */
export const photosJournalChantier = pgTable(
  "photos_journal_chantier",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    journalId: uuid("journal_id")
      .notNull()
      .references(() => journauxChantier.id, { onDelete: "cascade" }),
    chemin: text("chemin").notNull(),
    nomFichier: text("nom_fichier").notNull(),
    typeMime: text("type_mime").notNull(),
    tailleOctets: bigint("taille_octets", { mode: "number" }).notNull(),
    legende: text("legende"),
    deposeParUserId: uuid("depose_par_user_id").references(() => users.id, { onDelete: "set null" }),

    ...timestamps,
  },
  (t) => [uniqueIndex("photos_journal_chantier_chemin_unique").on(t.organizationId, t.chemin), index("photos_journal_chantier_journal_idx").on(t.journalId)],
);

/**
 * Présence d'un intervenant sur un chantier, un jour : arrivée, puis départ.
 *
 * Au départ, la journée se valorise : pour un intervenant payé à la journée,
 * un pointage (immuable, `pointages`) est écrit avec la fraction de journée
 * retenue et le chantier. C'est ce pointage, et lui seul, qui compte dans
 * ce qui est dû ; la présence n'en est que la preuve horaire.
 */
export const presencesChantier = pgTable(
  "presences_chantier",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projetId: uuid("projet_id")
      .notNull()
      .references(() => projets.id, { onDelete: "cascade" }),
    workerId: uuid("worker_id")
      .notNull()
      .references(() => workers.id, { onDelete: "restrict" }),
    jour: date("jour").notNull(),
    arrivee: timestamp("arrivee", { withTimezone: true }).notNull(),
    depart: timestamp("depart", { withTimezone: true }),
    /** Fraction de journée retenue au départ, en millièmes : 1000 la journée, 500 la demi. */
    fraction: integer("fraction"),
    /** Le pointage écrit au départ, quand l'intervenant est payé à la journée. */
    pointageId: uuid("pointage_id").references(() => pointages.id, { onDelete: "set null" }),
    saisiParUserId: uuid("saisi_par_user_id").references(() => users.id, { onDelete: "set null" }),
    note: text("note"),

    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("presences_chantier_jour_unique").on(t.projetId, t.workerId, t.jour).where(sql`${t.deletedAt} IS NULL`),
    index("presences_chantier_projet_idx").on(t.organizationId, t.projetId, t.jour),
    check("presences_chantier_ordre", sql`${t.depart} IS NULL OR ${t.depart} >= ${t.arrivee}`),
    check("presences_chantier_fraction", sql`${t.fraction} IS NULL OR ${t.fraction} BETWEEN 0 AND 1000`),
  ],
);

export type JournalChantier = typeof journauxChantier.$inferSelect;
export type PhotoJournalChantier = typeof photosJournalChantier.$inferSelect;
export type PresenceChantier = typeof presencesChantier.$inferSelect;
