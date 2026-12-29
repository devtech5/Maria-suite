import { sql } from "drizzle-orm";
import { boolean, check, date, index, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { money, primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";
import { commerciaux } from "@/modules/commerciaux/schema";
import { affaires } from "@/modules/crm/schema";
import { projets } from "@/modules/projets/schema";
import { tiers } from "@/modules/tiers/schema";

import type { Chiffres, EtapeIntegration, Objectifs, PiecePassation, SourceReperage, StadeChantier, StatutPassation, StatutRapportCommercial, StatutReperage } from "./regles";

const organisation = () =>
  uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });

/**
 * Chantier repéré en amont : permis de construire affiché, appel d'offres,
 * chantier vu en tournée, recommandation. Qualifié, il devient une affaire ;
 * sinon il s'écarte avec son motif. Règles dans `./regles.ts`.
 */
export const chantiersReperes = pgTable(
  "chantiers_reperes",
  {
    id: primaryId(),
    organizationId: organisation(),
    /** `REP-2026-00042`, attribué à la création. */
    numero: text("numero").notNull(),
    intitule: text("intitule").notNull(),
    source: text("source").$type<SourceReperage>().notNull(),
    /** N° du permis de construire, référence de l'avis d'appel d'offres. */
    reference: text("reference"),
    /** Commune, quartier, repère : « Cocody Angré, derrière la pharmacie ». */
    lieu: text("lieu"),
    stade: text("stade").$type<StadeChantier>().notNull(),
    /** Celui qui fait construire, tel que lu sur le panneau ; sa fiche client naît avec l'affaire. */
    maitreOuvrage: text("maitre_ouvrage"),
    telephone: text("telephone"),
    /** Architecte ou bureau d'études du projet, tel que lu ou dit sur place. */
    prescripteur: text("prescripteur"),
    montantEstime: money("montant_estime").notNull().default(0),
    /** Date limite de remise des offres. */
    dateLimite: date("date_limite"),
    repereLe: date("repere_le").notNull(),
    commercialId: uuid("commercial_id").references(() => commerciaux.id, { onDelete: "set null" }),
    statut: text("statut").$type<StatutReperage>().notNull().default("a_qualifier"),
    motifEcart: text("motif_ecart"),
    affaireId: uuid("affaire_id").references(() => affaires.id, { onDelete: "set null" }),
    notes: text("notes"),
    creePar: uuid("cree_par").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("chantiers_reperes_numero_unique").on(t.organizationId, t.numero),
    index("chantiers_reperes_statut_idx").on(t.organizationId, t.statut, t.dateLimite),
    check("chantiers_reperes_source", sql`${t.source} in ('permis_construire', 'appel_offres', 'tournee', 'recommandation', 'salon', 'autre')`),
    check("chantiers_reperes_stade", sql`${t.stade} in ('etude', 'permis_obtenu', 'gros_oeuvre', 'second_oeuvre', 'finitions', 'renovation')`),
    check("chantiers_reperes_statut", sql`${t.statut} in ('a_qualifier', 'qualifie', 'converti', 'ecarte')`),
    check("chantiers_reperes_montant", sql`${t.montantEstime} >= 0`),
    check("chantiers_reperes_ecart_motive", sql`${t.statut} <> 'ecarte' OR ${t.motifEcart} IS NOT NULL`),
  ],
);

/** Objectifs hebdomadaires d'un commercial, fixés par la Gérance, valables à partir d'un lundi jusqu'aux suivants. */
export const objectifsCommerciaux = pgTable(
  "objectifs_commerciaux",
  {
    id: primaryId(),
    organizationId: organisation(),
    commercialId: uuid("commercial_id")
      .notNull()
      .references(() => commerciaux.id, { onDelete: "cascade" }),
    aPartirDu: date("a_partir_du").notNull(),
    objectifs: jsonb("objectifs").$type<Objectifs>().notNull(),
    fixeParUserId: uuid("fixe_par_user_id").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [unique("objectifs_commerciaux_unique").on(t.commercialId, t.aPartirDu)],
);

/**
 * Rapport d'activité hebdomadaire à la Gérance : un par commercial et par
 * semaine. Les chiffres se FIGENT à la transmission ; tant que la Gérance ne
 * l'a pas vu, le commercial peut le corriger et le transmettre de nouveau.
 */
export const rapportsCommerciaux = pgTable(
  "rapports_commerciaux",
  {
    id: primaryId(),
    organizationId: organisation(),
    /** `RAC-2026-00042`, attribué à la première transmission. */
    numero: text("numero"),
    commercialId: uuid("commercial_id")
      .notNull()
      .references(() => commerciaux.id, { onDelete: "restrict" }),
    /** Le lundi. */
    semaine: date("semaine").notNull(),
    statut: text("statut").$type<StatutRapportCommercial>().notNull().default("brouillon"),
    chiffres: jsonb("chiffres").$type<Chiffres>(),
    objectifs: jsonb("objectifs").$type<Objectifs>(),
    faitsMarquants: text("faits_marquants"),
    difficultes: text("difficultes"),
    semaineProchaine: text("semaine_prochaine"),
    transmisLe: timestamp("transmis_le", { withTimezone: true }),
    /** Vrai si la PREMIÈRE transmission est arrivée avant le vendredi 16 h 30. */
    aTemps: boolean("a_temps"),
    vuLe: timestamp("vu_le", { withTimezone: true }),
    vuParUserId: uuid("vu_par_user_id").references(() => users.id, { onDelete: "set null" }),
    /** Le mot de la Gérance. */
    commentaire: text("commentaire"),
    rappeleLe: timestamp("rappele_le", { withTimezone: true }),
    retardSignaleLe: timestamp("retard_signale_le", { withTimezone: true }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("rapports_commerciaux_numero_unique").on(t.organizationId, t.numero),
    unique("rapports_commerciaux_semaine_unique").on(t.commercialId, t.semaine),
    index("rapports_commerciaux_org_idx").on(t.organizationId, t.semaine),
    check("rapports_commerciaux_statut", sql`${t.statut} in ('brouillon', 'transmis', 'vu')`),
    check("rapports_commerciaux_transmis", sql`${t.statut} = 'brouillon' OR (${t.numero} IS NOT NULL AND ${t.chiffres} IS NOT NULL AND ${t.transmisLe} IS NOT NULL)`),
  ],
);

/** Intégration d'un commercial en 30, 60 et 90 jours. Les étapes se cochent ; la Gérance clôt avec son bilan. */
export const parcoursIntegration = pgTable(
  "parcours_integration",
  {
    id: primaryId(),
    organizationId: organisation(),
    commercialId: uuid("commercial_id")
      .notNull()
      .references(() => commerciaux.id, { onDelete: "cascade" }),
    debut: date("debut").notNull(),
    etapes: jsonb("etapes").$type<EtapeIntegration[]>().notNull(),
    bilan: text("bilan"),
    closLe: timestamp("clos_le", { withTimezone: true }),
    creePar: uuid("cree_par").references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("parcours_integration_en_cours_unique").on(t.commercialId).where(sql`${t.closLe} IS NULL AND ${t.deletedAt} IS NULL`),
    check("parcours_integration_bilan", sql`${t.closLe} IS NULL OR ${t.bilan} IS NOT NULL`),
  ],
);

/** Passation d'une affaire gagnée aux équipes travaux. Acceptée, le projet est ouvert (ou rattaché). */
export const passationsChantier = pgTable(
  "passations_chantier",
  {
    id: primaryId(),
    organizationId: organisation(),
    /** `PAS-2026-00042`. */
    numero: text("numero").notNull(),
    affaireId: uuid("affaire_id")
      .notNull()
      .references(() => affaires.id, { onDelete: "restrict" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => tiers.id, { onDelete: "restrict" }),
    /** Le chantier, s'il existe déjà ; sinon il naît à l'acceptation. */
    projetId: uuid("projet_id").references(() => projets.id, { onDelete: "set null" }),
    /** Qui conduira les travaux. */
    destinataireUserId: uuid("destinataire_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    perimetre: text("perimetre").notNull(),
    delais: text("delais"),
    debutPrevu: date("debut_prevu"),
    finPrevue: date("fin_prevue"),
    vigilance: text("vigilance"),
    contactClient: text("contact_client"),
    pieces: jsonb("pieces").$type<PiecePassation[]>().notNull(),
    statut: text("statut").$type<StatutPassation>().notNull().default("transmise"),
    motifRenvoi: text("motif_renvoi"),
    transmiseParUserId: uuid("transmise_par_user_id").references(() => users.id, { onDelete: "set null" }),
    transmiseLe: timestamp("transmise_le", { withTimezone: true }).notNull().defaultNow(),
    traiteeParUserId: uuid("traitee_par_user_id").references(() => users.id, { onDelete: "set null" }),
    traiteeLe: timestamp("traitee_le", { withTimezone: true }),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("passations_chantier_numero_unique").on(t.organizationId, t.numero),
    unique("passations_chantier_affaire_unique").on(t.affaireId),
    index("passations_chantier_org_idx").on(t.organizationId, t.statut),
    check("passations_chantier_statut", sql`${t.statut} in ('transmise', 'acceptee', 'renvoyee')`),
    check("passations_chantier_renvoi_motive", sql`${t.statut} <> 'renvoyee' OR ${t.motifRenvoi} IS NOT NULL`),
    check("passations_chantier_periode", sql`${t.finPrevue} IS NULL OR ${t.debutPrevu} IS NULL OR ${t.finPrevue} >= ${t.debutPrevu}`),
  ],
);

export type ChantierRepere = typeof chantiersReperes.$inferSelect;
export type RapportCommercial = typeof rapportsCommerciaux.$inferSelect;
export type ParcoursIntegration = typeof parcoursIntegration.$inferSelect;
export type PassationChantier = typeof passationsChantier.$inferSelect;
