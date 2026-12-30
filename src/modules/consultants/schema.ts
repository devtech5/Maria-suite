import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, index, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { money, primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";
import { tiers } from "@/modules/tiers/schema";

import type { Domaine, GenrePiece, GenreRencontre, Periodicite, Priorite, StatutMission, StatutRecommandation } from "./regles";

const entreprise = () =>
  uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });
const compte = (nom: string) => uuid(nom).references(() => users.id, { onDelete: "set null" });

/**
 * Cabinet qui suit l'entreprise sous contrat : comptable, QHSE, juridique…
 * Coordonnées, contacts et compte fournisseur restent sur sa fiche tiers.
 * Règles dans `./regles.ts`.
 */
export const cabinetsConsultants = pgTable(
  "cabinets_consultants",
  {
    id: primaryId(),
    organizationId: entreprise(),
    tiersId: uuid("tiers_id")
      .notNull()
      .references(() => tiers.id, { onDelete: "restrict" }),
    domaine: text("domaine").$type<Domaine>().notNull(),
    /** Ce que le cabinet fait pour l'entreprise, en une phrase. */
    objet: text("objet"),
    /** Le collaborateur qui tient la relation. */
    suiviParUserId: compte("suivi_par_user_id"),
    contratReference: text("contrat_reference"),
    contratDebut: date("contrat_debut"),
    contratFin: date("contrat_fin"),
    honoraires: money("honoraires"),
    periodicite: text("periodicite").$type<Periodicite>(),
    actif: boolean("actif").notNull().default(true),
    notes: text("notes"),
    /** Le terme déjà annoncé : un contrat prolongé se rappelle à nouveau. */
    rappelePour: date("rappele_pour"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("cabinets_consultants_tiers_unique").on(t.organizationId, t.tiersId).where(sql`${t.deletedAt} is null`),
    check("cabinets_consultants_honoraires", sql`${t.honoraires} IS NULL OR (${t.honoraires} >= 0 AND ${t.periodicite} IS NOT NULL)`),
    check("cabinets_consultants_contrat", sql`${t.contratDebut} IS NULL OR ${t.contratFin} IS NULL OR ${t.contratFin} >= ${t.contratDebut}`),
  ],
);

const cabinet = () =>
  uuid("cabinet_id")
    .notNull()
    .references(() => cabinetsConsultants.id, { onDelete: "restrict" });

/** Une mission confiée : bilan annuel, audit de chantier, mise en conformité. */
export const missionsConsultants = pgTable(
  "missions_consultants",
  {
    id: primaryId(),
    organizationId: entreprise(),
    cabinetId: cabinet(),
    /** MC-2027-00001. */
    numero: text("numero").notNull(),
    objet: text("objet").notNull(),
    description: text("description"),
    debut: date("debut"),
    echeance: date("echeance"),
    statut: text("statut").$type<StatutMission>().notNull().default("prevue"),
    motifAnnulation: text("motif_annulation"),
    rappelePour: date("rappele_pour"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("missions_consultants_numero_unique").on(t.organizationId, t.numero),
    index("missions_consultants_cabinet_idx").on(t.organizationId, t.cabinetId),
    check("missions_consultants_statut", sql`${t.statut} IN ('prevue', 'en_cours', 'terminee', 'annulee')`),
    check("missions_consultants_annulee", sql`${t.statut} <> 'annulee' OR ${t.motifAnnulation} IS NOT NULL`),
  ],
);

const mission = () => uuid("mission_id").references(() => missionsConsultants.id, { onDelete: "restrict" });

/** Une visite, une réunion ou un audit du cabinet, avec son compte rendu. */
export const rencontresConsultants = pgTable(
  "rencontres_consultants",
  {
    id: primaryId(),
    organizationId: entreprise(),
    cabinetId: cabinet(),
    missionId: mission(),
    genre: text("genre").$type<GenreRencontre>().notNull(),
    jour: date("jour").notNull(),
    participants: text("participants"),
    compteRendu: text("compte_rendu"),
    saisiParUserId: compte("saisi_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [index("rencontres_consultants_cabinet_idx").on(t.organizationId, t.cabinetId, t.jour)],
);

/** Ce que le cabinet demande de faire, qui s'en charge et pour quand. */
export const recommandationsConsultants = pgTable(
  "recommandations_consultants",
  {
    id: primaryId(),
    organizationId: entreprise(),
    cabinetId: cabinet(),
    missionId: mission(),
    texte: text("texte").notNull(),
    priorite: text("priorite").$type<Priorite>().notNull().default("normale"),
    echeance: date("echeance"),
    responsableUserId: compte("responsable_user_id"),
    statut: text("statut").$type<StatutRecommandation>().notNull().default("a_faire"),
    /** Ce qui a été fait, ou pourquoi elle est écartée. */
    reponse: text("reponse"),
    traiteeParUserId: compte("traitee_par_user_id"),
    traiteeLe: timestamp("traitee_le", { withTimezone: true }),
    rappelePour: date("rappele_pour"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    index("recommandations_consultants_cabinet_idx").on(t.organizationId, t.cabinetId, t.statut),
    index("recommandations_consultants_responsable_idx").on(t.organizationId, t.responsableUserId, t.statut),
    check("recommandations_consultants_statut", sql`${t.statut} IN ('a_faire', 'faite', 'ecartee')`),
    check("recommandations_consultants_ecartee", sql`${t.statut} <> 'ecartee' OR ${t.reponse} IS NOT NULL`),
  ],
);

/**
 * Rapports remis et contrats. Hors du module Documents : sa bibliothèque se
 * lit par des comptes qui n'ont pas à voir l'avis d'un cabinet.
 */
export const piecesConsultants = pgTable(
  "pieces_consultants",
  {
    id: primaryId(),
    organizationId: entreprise(),
    cabinetId: cabinet(),
    missionId: mission(),
    genre: text("genre").$type<GenrePiece>().notNull(),
    nom: text("nom").notNull(),
    recueLe: date("recue_le").notNull(),
    chemin: text("chemin").notNull(),
    nomFichier: text("nom_fichier").notNull(),
    typeMime: text("type_mime").notNull(),
    tailleOctets: bigint("taille_octets", { mode: "number" }).notNull(),
    deposeParUserId: compte("depose_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [index("pieces_consultants_cabinet_idx").on(t.organizationId, t.cabinetId, t.recueLe)],
);
