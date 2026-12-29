import { sql } from "drizzle-orm";
import { check, date, index, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";
import { projets } from "@/modules/projets/schema";

import type { Avis, ChiffresHebdo, EtapeFaite, EtatMateriel, NatureControle, PointControle, StatutHebdo } from "./regles";

const organisation = () =>
  uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });
const projet = () =>
  uuid("projet_id")
    .notNull()
    .references(() => projets.id, { onDelete: "cascade" });
const compte = (nom: string) => uuid(nom).references(() => users.id, { onDelete: "set null" });

/** Le plan de travail du technicien sur un chantier : un seul par projet. */
export const plansTravail = pgTable(
  "plans_travail",
  {
    id: primaryId(),
    organizationId: organisation(),
    projetId: projet(),
    /** `PT-2026-00012`, attribué à l'ouverture. */
    numero: text("numero").notNull(),
    /** Premier jour des études : les échéances s'en déduisent. */
    debut: date("debut").notNull(),
    objectifs: text("objectifs"),
    contraintes: text("contraintes"),
    avis: text("avis").$type<Avis>(),
    etapes: jsonb("etapes").$type<EtapeFaite[]>().notNull().default([]),
    materiel: jsonb("materiel").$type<Record<string, EtatMateriel>>().notNull().default({}),
    /** Le conducteur de travaux a déclaré le chantier prêt à démarrer. */
    pretLe: timestamp("pret_le", { withTimezone: true }),
    pretParUserId: compte("pret_par_user_id"),
    creePar: compte("cree_par"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("plans_travail_projet_unique").on(t.projetId),
    unique("plans_travail_numero_unique").on(t.organizationId, t.numero),
    check("plans_travail_avis", sql`${t.avis} is null or ${t.avis} in ('favorable', 'sous_conditions', 'defavorable')`),
  ],
);

/** Rapport d'un chantier pour une semaine. Transmis, ses chiffres sont figés ; vu, plus rien ne bouge. */
export const rapportsHebdoChantier = pgTable(
  "rapports_hebdo_chantier",
  {
    id: primaryId(),
    organizationId: organisation(),
    projetId: projet(),
    /** `RHC-2026-00012`, attribué à la première transmission. */
    numero: text("numero"),
    /** Le lundi de la semaine. */
    semaine: date("semaine").notNull(),
    statut: text("statut").$type<StatutHebdo>().notNull().default("brouillon"),
    chiffres: jsonb("chiffres").$type<ChiffresHebdo>(),
    bilan: text("bilan"),
    difficultes: text("difficultes"),
    besoins: text("besoins"),
    semaineProchaine: text("semaine_prochaine"),
    redigeParUserId: compte("redige_par_user_id"),
    transmisLe: timestamp("transmis_le", { withTimezone: true }),
    vuLe: timestamp("vu_le", { withTimezone: true }),
    vuParUserId: compte("vu_par_user_id"),
    commentaire: text("commentaire"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("rapports_hebdo_chantier_semaine_unique").on(t.projetId, t.semaine),
    unique("rapports_hebdo_chantier_numero_unique").on(t.organizationId, t.numero),
    check("rapports_hebdo_chantier_statut", sql`${t.statut} in ('brouillon', 'transmis', 'vu')`),
    check("rapports_hebdo_chantier_lundi", sql`extract(isodow from ${t.semaine}) = 1`),
    check("rapports_hebdo_chantier_fige", sql`${t.statut} = 'brouillon' or (${t.numero} is not null and ${t.chiffres} is not null)`),
  ],
);

/** Contrôle de qualité, de sécurité, ou réception d'un ouvrage. Un contrôle enregistré ne se réécrit pas : on en refait un. */
export const controlesChantier = pgTable(
  "controles_chantier",
  {
    id: primaryId(),
    organizationId: organisation(),
    projetId: projet(),
    /** `CTL-2026-00012`. */
    numero: text("numero").notNull(),
    nature: text("nature").$type<NatureControle>().notNull(),
    jour: date("jour").notNull(),
    /** Ouvrage ou zone contrôlés : « Dalle du R+1 ». */
    ouvrage: text("ouvrage").notNull(),
    points: jsonb("points").$type<PointControle[]>().notNull(),
    observations: text("observations"),
    /** Personnes présentes, en clair : client, architecte, sous-traitant. */
    presents: text("presents"),
    controleParUserId: compte("controle_par_user_id"),
    ...timestamps,
  },
  (t) => [
    unique("controles_chantier_numero_unique").on(t.organizationId, t.numero),
    index("controles_chantier_projet_idx").on(t.projetId, t.jour),
    check("controles_chantier_nature", sql`${t.nature} in ('qualite', 'securite', 'reception')`),
  ],
);

/** Réserve née d'un point non conforme, à lever. */
export const reservesChantier = pgTable(
  "reserves_chantier",
  {
    id: primaryId(),
    organizationId: organisation(),
    projetId: projet(),
    controleId: uuid("controle_id")
      .notNull()
      .references(() => controlesChantier.id, { onDelete: "cascade" }),
    point: text("point").notNull(),
    description: text("description").notNull(),
    /** Qui corrige, en clair : une équipe, un sous-traitant. */
    chargeDe: text("charge_de"),
    echeance: date("echeance"),
    leveeLe: date("levee_le"),
    leveeParUserId: compte("levee_par_user_id"),
    leveeNote: text("levee_note"),
    ...timestamps,
  },
  (t) => [
    index("reserves_chantier_projet_idx").on(t.organizationId, t.projetId, t.leveeLe),
    check("reserves_chantier_levee", sql`${t.leveeLe} is null or ${t.leveeNote} is not null`),
  ],
);

export type PlanTravail = typeof plansTravail.$inferSelect;
export type RapportHebdo = typeof rapportsHebdoChantier.$inferSelect;
export type ControleChantier = typeof controlesChantier.$inferSelect;
export type ReserveChantier = typeof reservesChantier.$inferSelect;
