import { sql } from "drizzle-orm";
import { check, date, index, integer, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { money, primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";
import { actifs, statutActif } from "@/modules/actifs/schema";
import { comptesTresorerie } from "@/modules/tresorerie/schema";

import { ORDRE_CATEGORIES } from "./amortissements-regles";
import { ETATS_BIEN, MOTIFS_SORTIE } from "./cessions-regles";

/**
 * Plan d'amortissement d'un actif de l'entreprise. La valeur y est recopiée :
 * une fiche du parc corrigée plus tard ne doit pas changer des dotations déjà
 * passées en écriture.
 */
export const plansAmortissement = pgTable(
  "plans_amortissement",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    actifId: uuid("actif_id")
      .notNull()
      .references(() => actifs.id, { onDelete: "restrict" }),
    categorie: text("categorie").notNull(),
    valeur: money("valeur").notNull(),
    valeurResiduelle: money("valeur_residuelle").notNull().default(0),
    miseEnService: date("mise_en_service").notNull(),
    dureeMois: integer("duree_mois").notNull(),
    repriseExercice: text("reprise_exercice"),
    cumulAnterieur: money("cumul_anterieur").notNull().default(0),
    sortieLe: date("sortie_le"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("plans_amortissement_actif").on(t.actifId),
    index("plans_amortissement_org_idx").on(t.organizationId),
    check("plans_amortissement_categorie", sql`${t.categorie} IN ${sql.raw(`(${ORDRE_CATEGORIES.map((c) => `'${c}'`).join(", ")})`)}`),
    check("plans_amortissement_valeurs", sql`${t.valeur} > 0 AND ${t.valeurResiduelle} >= 0 AND ${t.valeurResiduelle} < ${t.valeur} AND ${t.cumulAnterieur} >= 0`),
    check("plans_amortissement_duree", sql`${t.dureeMois} BETWEEN 12 AND 600`),
  ],
);

/** Dotation d'un actif pour un exercice, telle qu'elle est passée en écriture. */
export const dotationsAmortissement = pgTable(
  "dotations_amortissement",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plansAmortissement.id, { onDelete: "restrict" }),
    exercice: text("exercice").notNull(),
    montant: money("montant").notNull(),
    /** Numéro de l'écriture commune à toutes les dotations de l'exercice. */
    ecriture: text("ecriture").notNull(),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("dotations_amortissement_exercice").on(t.planId, t.exercice),
    index("dotations_amortissement_org_idx").on(t.organizationId, t.exercice),
    check("dotations_amortissement_montant", sql`${t.montant} > 0`),
  ],
);

const parmi = (valeurs: object) => sql.raw(`(${Object.keys(valeurs).map((v) => `'${v}'`).join(", ")})`);

/**
 * Sortie d'un équipement : vente, mise au rebut, perte. Tout ce qui a servi au
 * calcul est figé ici. Une sortie annulée reste, avec son numéro et son motif.
 */
export const cessionsImmobilisation = pgTable(
  "cessions_immobilisation",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plansAmortissement.id, { onDelete: "restrict" }),
    numero: text("numero").notNull(),
    motif: text("motif").notNull(),
    sortieLe: date("sortie_le").notNull(),
    acquereur: text("acquereur"),
    etat: text("etat").notNull(),
    precision: text("precision"),
    /** Prix d'achat, usure et valeur restante au jour de la sortie. */
    valeur: money("valeur").notNull(),
    cumul: money("cumul").notNull(),
    prixConseille: money("prix_conseille").notNull(),
    prixHt: money("prix_ht").notNull().default(0),
    taxe: money("taxe").notNull().default(0),
    /** État du bien dans le parc avant la sortie, rendu si on l'annule. */
    statutAvant: statutActif("statut_avant").notNull(),
    ecritureSortie: text("ecriture_sortie").notNull(),
    ecritureVente: text("ecriture_vente"),
    encaisseeLe: date("encaissee_le"),
    compteTresorerieId: uuid("compte_tresorerie_id").references(() => comptesTresorerie.id, { onDelete: "restrict" }),
    ecritureEncaissement: text("ecriture_encaissement"),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    annuleeLe: timestamp("annulee_le", { withTimezone: true }),
    motifAnnulation: text("motif_annulation"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("cessions_immobilisation_numero").on(t.organizationId, t.numero),
    uniqueIndex("cessions_immobilisation_plan").on(t.planId).where(sql`${t.annuleeLe} is null`),
    check("cessions_immobilisation_motif", sql`${t.motif} IN ${parmi(MOTIFS_SORTIE)}`),
    check("cessions_immobilisation_etat", sql`${t.etat} IN ${parmi(ETATS_BIEN)}`),
    check("cessions_immobilisation_montants", sql`${t.valeur} > 0 AND ${t.cumul} BETWEEN 0 AND ${t.valeur} AND ${t.taxe} >= 0 AND (${t.motif} = 'vente') = (${t.prixHt} > 0) AND (${t.motif} = 'vente' OR ${t.taxe} = 0)`),
  ],
);
