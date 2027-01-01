import { sql } from "drizzle-orm";
import { boolean, check, date, index, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";

import type { ContenuAudit, Reponse, StatutCorrection } from "./regles";

const entreprise = () =>
  uuid("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });
const compte = (nom: string) => uuid(nom).references(() => users.id, { onDelete: "set null" });

/** L'accès d'un compte à l'audit, décidé par la PDG. Sans ligne, le rôle décide (`roleVoitAudit`). */
export const accesAudit = pgTable(
  "acces_audit",
  {
    id: primaryId(),
    organizationId: entreprise(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ouvert: boolean("ouvert").notNull(),
    decideParUserId: uuid("decide_par_user_id").notNull(),
    ...timestamps,
  },
  (t) => [unique("acces_audit_compte").on(t.organizationId, t.userId)],
);

/** La dernière réponse à un point que l'application ne peut pas voir. Les précédentes sont au journal. */
export const declarationsAudit = pgTable(
  "declarations_audit",
  {
    id: primaryId(),
    organizationId: entreprise(),
    /** Clé de `POINTS`. */
    point: text("point").notNull(),
    reponse: text("reponse").$type<Reponse>().notNull(),
    precision: text("precision"),
    verifieLe: date("verifie_le").notNull(),
    verifieParUserId: compte("verifie_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("declarations_audit_point").on(t.organizationId, t.point),
    check("declarations_audit_reponse", sql`${t.reponse} IN ('conforme', 'non_conforme', 'sans_objet')`),
    check("declarations_audit_motivee", sql`${t.reponse} = 'conforme' OR ${t.precision} IS NOT NULL`),
  ],
);

/** Un élément relevé à raison ou à tort, mais expliqué : il quitte la liste, pas le rapport. */
export const justificationsAudit = pgTable(
  "justifications_audit",
  {
    id: primaryId(),
    organizationId: entreprise(),
    controle: text("controle").notNull(),
    cible: text("cible").notNull(),
    libelle: text("libelle").notNull(),
    motif: text("motif").notNull(),
    justifieParUserId: compte("justifie_par_user_id"),
    ...timestamps,
  },
  (t) => [unique("justifications_audit_cible").on(t.organizationId, t.controle, t.cible)],
);

/** Une correction confiée à quelqu'un, pour une date. */
export const correctionsAudit = pgTable(
  "corrections_audit",
  {
    id: primaryId(),
    organizationId: entreprise(),
    /** COR-2027-00001. */
    numero: text("numero").notNull(),
    /** Clé d'un contrôle ou d'un point ; nulle pour un constat libre. */
    sujet: text("sujet"),
    texte: text("texte").notNull(),
    responsableUserId: compte("responsable_user_id"),
    echeance: date("echeance"),
    statut: text("statut").$type<StatutCorrection>().notNull().default("a_faire"),
    /** Ce qui a été fait, ou pourquoi elle est abandonnée. */
    reponse: text("reponse"),
    traiteeParUserId: compte("traitee_par_user_id"),
    traiteeLe: timestamp("traitee_le", { withTimezone: true }),
    creeParUserId: compte("cree_par_user_id"),
    /** L'échéance déjà rappelée : la repousser relance le rappel. */
    rappelePour: date("rappele_pour"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    unique("corrections_audit_numero").on(t.organizationId, t.numero),
    index("corrections_audit_responsable_idx").on(t.organizationId, t.responsableUserId, t.statut),
    check("corrections_audit_statut", sql`${t.statut} IN ('a_faire', 'faite', 'abandonnee')`),
    check("corrections_audit_abandon", sql`${t.statut} <> 'abandonnee' OR ${t.reponse} IS NOT NULL`),
  ],
);

/** Un audit arrêté à une date : figé, il se compare au suivant. */
export const auditsInternes = pgTable(
  "audits_internes",
  {
    id: primaryId(),
    organizationId: entreprise(),
    /** AUD-2027-00001. */
    numero: text("numero").notNull(),
    jour: date("jour").notNull(),
    contenu: jsonb("contenu").$type<ContenuAudit>().notNull(),
    conclusion: text("conclusion"),
    arreteParUserId: compte("arrete_par_user_id"),
    arreteParNom: text("arrete_par_nom").notNull(),
    ...timestamps,
  },
  (t) => [unique("audits_internes_numero").on(t.organizationId, t.numero), index("audits_internes_jour_idx").on(t.organizationId, t.jour)],
);

/** Points critiques déjà annoncés dans la cloche. La ligne part avec le problème : s'il revient, il se réannonce. */
export const alertesAudit = pgTable(
  "alertes_audit",
  { id: primaryId(), organizationId: entreprise(), controle: text("controle").notNull(), cible: text("cible").notNull(), ...timestamps },
  (t) => [uniqueIndex("alertes_audit_unique").on(t.organizationId, t.controle, t.cible)],
);
