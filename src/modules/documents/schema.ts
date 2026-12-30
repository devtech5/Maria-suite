import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

import { primaryId, rowVersion, timestamps } from "@/db/schema/_shared";
import { users } from "@/db/schema/auth";
import { organizations } from "@/db/schema/tenancy";

/**
 * Périmètre volontairement resserré.
 *
 * Le concurrent en fait un pilier : son module embarque un tableur et un
 * traitement de texte reconstruits à la main — des mois d'effort pour
 * concurrencer un logiciel que le client possède déjà.
 *
 * Ici, ce n'est pas un espace de stockage mais une PIÈCE JOINTE disponible
 * partout. Sa seule valeur propre est le rattachement : un contrat lié à son
 * client, un justificatif lié à son écriture, un permis lié à son conducteur.
 * Un fichier qui ne pointe vers rien n'est qu'un fichier.
 */

/**
 * Nature de l'entité à laquelle un document se rattache.
 *
 * Rattachement POLYMORPHE, comme `entity_codes` : un type et un identifiant,
 * sans clé étrangère. Une colonne par entité obligerait à migrer la table à
 * chaque module livré, et une pièce jointe doit pouvoir viser un objet dont le
 * module n'existe pas encore.
 *
 * Le prix est assumé : rien en base n'empêche un identifiant orphelin. C'est
 * la résolution à l'affichage qui le signale, et un rattachement perdu coûte
 * moins cher qu'un schéma qu'on n'ose plus faire évoluer.
 */
export const typeEntiteDocument = pgEnum("type_entite_document", [
  "tiers",
  "employe",
  "intervenant",
  "actif",
  "article",
  "vente",
  "ecriture",
  "contrat",
  "mission",
  "organisation",
]);

/**
 * Qui peut voir le document.
 *
 * `prive` n'est pas décoratif : une pièce d'identité, un contrat de travail ou
 * un avertissement disciplinaire ne se montrent pas à toute l'équipe. Le
 * niveau se décide au dépôt, pas après coup.
 */
export const visibiliteDocument = pgEnum("visibilite_document", [
  "prive",
  "restreint",
  "equipe",
]);

/**
 * Document : le fichier vit dans le dépôt, sa fiche vit ici.
 *
 * `chemin` est la clé dans le dépôt de fichiers, préfixée par l'entreprise.
 * Elle peut être NULLE : une fiche sans fichier reste légitime tant que le
 * dépôt n'est pas configuré, ou quand le document est un original papier dont
 * on suit seulement l'échéance — une police d'assurance rangée dans un tiroir
 * expire tout aussi bien.
 *
 * Le nom d'origine est conservé à part : le chemin porte un identifiant, pas
 * un nom lisible, et « Contrat de bail — Cocody 101.pdf » doit se réafficher
 * tel qu'il a été déposé.
 */
export const documents = pgTable(
  "documents",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),

    nom: text("nom").notNull(),
    /** Regroupement libre : Contrats, Ressources humaines, Parc, Comptabilité. */
    categorie: text("categorie"),

    /** Rattachement. Les deux vont ensemble ou pas du tout. */
    entiteType: typeEntiteDocument("entite_type"),
    entiteId: uuid("entite_id"),
    /**
     * Libellé de l'entité au moment du dépôt. Recopié, jamais lu par jointure :
     * un rattachement polymorphe ne se joint pas, et l'écran doit rester
     * lisible même si l'objet visé a été renommé ou archivé.
     */
    entiteLibelle: text("entite_libelle"),

    visibilite: visibiliteDocument("visibilite").notNull().default("equipe"),

    /** Clé dans le dépôt de fichiers. Nulle tant qu'aucun fichier n'est joint. */
    chemin: text("chemin"),
    /** Nom du fichier tel que déposé, pour le réafficher et le retélécharger. */
    nomFichier: text("nom_fichier"),
    typeMime: text("type_mime"),
    tailleOctets: bigint("taille_octets", { mode: "number" }),

    /**
     * Échéance propre au document : assurance, agrément, visite, contrat.
     *
     * C'est ce qui distingue une pièce jointe d'un fichier posé sur un bureau.
     * Une attestation qui expire sans que personne ne le sache immobilise un
     * véhicule au premier contrôle.
     */
    expireLe: date("expire_le"),

    notes: text("notes"),
    deposeParUserId: uuid("depose_par_user_id"),

    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    /** Un chemin ne sert qu'un document : deux fiches sur le même fichier feraient
        disparaître l'une en supprimant l'autre. */
    unique("documents_chemin_unique").on(t.organizationId, t.chemin),
    /**
     * Le rattachement est un couple : un type sans identifiant ne vise rien, un
     * identifiant sans type ne se résout pas.
     */
    check(
      "documents_rattachement_complet",
      sql`(${t.entiteType} IS NULL AND ${t.entiteId} IS NULL)
          OR (${t.entiteType} IS NOT NULL AND ${t.entiteId} IS NOT NULL)`,
    ),
    check(
      "documents_taille_positive",
      sql`${t.tailleOctets} IS NULL OR ${t.tailleOctets} > 0`,
    ),
    index("documents_entite_idx").on(t.organizationId, t.entiteType, t.entiteId),
    index("documents_expiration_idx").on(t.organizationId, t.expireLe),
  ],
);

/**
 * État d'une demande de signature.
 *
 * `partielle` existe parce qu'un document à moitié signé n'engage personne, et
 * qu'il faut néanmoins savoir qui a déjà signé pour relancer les autres. Le
 * confondre avec `envoyee` ferait relancer ceux qui ont fait leur part.
 */
export const statutSignature = pgEnum("statut_signature", [
  "brouillon",
  "envoyee",
  "partielle",
  "signee",
  "expiree",
  "annulee",
  "refusee",
]);

/**
 * `sequentiel` : chacun signe à son tour, le suivant n'est invité qu'une fois
 * le précédent passé. `parallele` : tous sont invités en même temps.
 */
export const modeSignature = pgEnum("mode_signature", ["sequentiel", "parallele"]);

/**
 * Demande de signature.
 *
 * ⚠️ Signature électronique SIMPLE. Le certificat joint au PDF est un relevé
 * de preuves (qui, quand, d'où, empreintes), produit par l'application : il
 * n'y a ni certificat cryptographique, ni horodatage qualifié, ni prestataire
 * de confiance. Ce n'est pas une signature qualifiée au sens réglementaire,
 * et l'écran doit le dire plutôt que de le laisser croire.
 *
 * Une demande n'aboutit que lorsque TOUS les signataires ont signé. Tant qu'il
 * en manque un, le document n'a aucune valeur, même partiellement signé.
 */
export const demandesSignature = pgTable(
  "demandes_signature",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),

    /** Numéro séquentiel : SIG-2026-00057. */
    reference: text("reference").notNull(),

    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),

    statut: statutSignature("statut").notNull().default("brouillon"),

    /**
     * Code à six chiffres transmis HORS du canal d'envoi — de vive voix, par un
     * autre numéro. C'est lui qui empêche un tiers ayant accès au message de
     * signer à la place du destinataire. Sans lui, le lien seul suffit.
     */
    codeSecurite: boolean("code_securite").notNull().default(false),

    /** Terme de la demande. Passé, elle se relance depuis le début. */
    expireLe: timestamp("expire_le", { withTimezone: true }).notNull(),
    /** Date de complétion : renseignée quand le DERNIER signataire a signé. */
    signeeLe: timestamp("signee_le", { withTimezone: true }),

    notes: text("notes"),
    userId: uuid("user_id"),

    mode: modeSignature("mode").notNull().default("sequentiel"),
    /** Mot joint à l'invitation, lu par chaque signataire. */
    message: text("message"),
    /** Relance automatique tous les N jours ; 0 : aucune. */
    relanceJours: integer("relance_jours").notNull().default(0),
    envoyeeLe: timestamp("envoyee_le", { withTimezone: true }),
    /** Motif d'annulation, donné par le demandeur. */
    motifAnnulation: text("motif_annulation"),

    /**
     * Copie FIGÉE du document, en PDF : c'est elle que chacun lit et signe.
     * Remplacer ou effacer le document d'origine n'y change rien. Nulle pour
     * les demandes d'avant la signature à l'écran, qui ne sont qu'un suivi.
     */
    cheminOriginal: text("chemin_original"),
    /** SHA-256 de la copie figée, imprimé sur le certificat. */
    empreinteOriginal: text("empreinte_original"),
    pages: integer("pages"),

    /** PDF signé, certificat de preuve compris. Nul tant que tous n'ont pas signé. */
    cheminFinal: text("chemin_final"),
    empreinteFinal: text("empreinte_final"),
    /** Numéro de l'archive scellée du PDF signé (ARC-…), chez le demandeur. */
    archiveNumero: text("archive_numero"),

    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    check("demandes_signature_relance", sql`${t.relanceJours} BETWEEN 0 AND 30`),
    unique("demandes_signature_reference_unique").on(t.organizationId, t.reference),
    index("demandes_signature_statut_idx").on(t.organizationId, t.statut),
    index("demandes_signature_document_idx").on(t.documentId),
  ],
);

/**
 * Signataire d'une demande.
 *
 * `interne` distingue le collaborateur du tiers extérieur : le premier signe depuis
 * son compte, le second depuis un lien reçu. Les traiter pareil obligerait à
 * ouvrir un compte à chaque client qui signe un devis.
 */
export const signataires = pgTable(
  "signataires",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),

    demandeId: uuid("demande_id")
      .notNull()
      .references(() => demandesSignature.id, { onDelete: "cascade" }),

    nom: text("nom").notNull(),
    interne: boolean("interne").notNull().default(false),
    telephone: text("telephone"),
    email: text("email"),

    /** Rang d'affichage et de relance. */
    ordre: bigint("ordre", { mode: "number" }).notNull().default(0),

    signeLe: timestamp("signe_le", { withTimezone: true }),
    /**
     * Adresse d'où la signature a été apposée. Seule trace technique conservée :
     * elle ne prouve pas une identité, elle situe un geste.
     */
    signeDepuis: text("signe_depuis"),

    /** Compte du signataire interne : lui seul signe à cette place. */
    userId: uuid("user_id"),
    /** Qualité imprimée sur le certificat : « Gérant de BTP Services ». */
    fonction: text("fonction"),

    inviteLe: timestamp("invite_le", { withTimezone: true }),
    consulteLe: timestamp("consulte_le", { withTimezone: true }),
    relanceLe: timestamp("relance_le", { withTimezone: true }),
    refuseLe: timestamp("refuse_le", { withTimezone: true }),
    motifRefus: text("motif_refus"),

    /** « dessinee » (au doigt, au stylet, à la souris) ou « tapee » (nom en écriture cursive). */
    signatureMode: text("signature_mode"),
    /** Tracé SVG vérifié (`verifierTrace`), ou nom tapé, selon le mode. */
    signature: text("signature"),
    /** Paraphe : mêmes règles que la signature. Nul si aucune zone n'en demande. */
    paraphe: text("paraphe"),
    /** Ce que le signataire a écrit dans ses zones de texte, par identifiant de zone. */
    reponses: jsonb("reponses").$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
    appareil: text("appareil"),

    /** Changer de version annule les liens déjà envoyés (adresse corrigée). */
    lienVersion: integer("lien_version").notNull().default(1),
    /** Code à six chiffres, chiffré : le demandeur doit pouvoir le relire pour le donner de vive voix. */
    codeChiffre: text("code_chiffre"),
    codeEchecs: integer("code_echecs").notNull().default(0),

    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    index("signataires_demande_idx").on(t.demandeId, t.ordre),
    index("signataires_user_idx").on(t.organizationId, t.userId),
    check("signataires_signature_mode", sql`${t.signatureMode} IS NULL OR ${t.signatureMode} IN ('dessinee', 'tapee')`),
    check("signataires_issue_unique", sql`${t.signeLe} IS NULL OR ${t.refuseLe} IS NULL`),
  ],
);

/**
 * Zone posée sur une page du PDF : où signer, parapher, dater.
 *
 * Position et taille en DIX-MILLIÈMES de la page telle qu'elle s'affiche,
 * depuis le coin haut gauche : des entiers, indépendants de l'écran et du
 * format de la page.
 */
export const zonesSignature = pgTable(
  "zones_signature",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    demandeId: uuid("demande_id")
      .notNull()
      .references(() => demandesSignature.id, { onDelete: "cascade" }),
    signataireId: uuid("signataire_id")
      .notNull()
      .references(() => signataires.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    /** Page, à partir de 1. */
    page: integer("page").notNull(),
    x: integer("x").notNull(),
    y: integer("y").notNull(),
    largeur: integer("largeur").notNull(),
    hauteur: integer("hauteur").notNull(),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    index("zones_signature_demande_idx").on(t.demandeId, t.page),
    check("zones_signature_type", sql`${t.type} IN ('signature', 'paraphe', 'date', 'nom', 'mention')`),
    check(
      "zones_signature_dans_la_page",
      sql`${t.page} >= 1 AND ${t.x} >= 0 AND ${t.y} >= 0 AND ${t.largeur} > 0 AND ${t.hauteur} > 0
          AND ${t.x} + ${t.largeur} <= 10000 AND ${t.y} + ${t.hauteur} <= 10000`,
    ),
  ],
);

/**
 * Piste d'audit d'une demande : chaque geste, daté, avec l'adresse et
 * l'appareil. On y AJOUTE seulement ; elle s'imprime sur le certificat.
 */
export const evenementsSignature = pgTable(
  "evenements_signature",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    demandeId: uuid("demande_id")
      .notNull()
      .references(() => demandesSignature.id, { onDelete: "cascade" }),
    signataireId: uuid("signataire_id").references(() => signataires.id, { onDelete: "set null" }),
    type: text("type").notNull(),
    /** Nom de l'auteur au moment du geste, recopié. */
    acteur: text("acteur").notNull(),
    detail: text("detail"),
    adresseIp: text("adresse_ip"),
    appareil: text("appareil"),
    ...timestamps,
  },
  (t) => [index("evenements_signature_demande_idx").on(t.demandeId, t.createdAt)],
);

/**
 * La signature qu'un compte garde pour les fois suivantes. Une par compte, et
 * lui seul la voit et s'en sert : elle n'est jamais apposée sans son geste.
 */
export const signaturesEnregistrees = pgTable(
  "signatures_enregistrees",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    signature: text("signature").notNull(),
    paraphe: text("paraphe"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [unique("signatures_enregistrees_unique").on(t.organizationId, t.userId)],
);

/**
 * Signature apposée sur une fiche de L'APPLICATION — bon de caisse, congé,
 * contrat, journal de chantier… —, dans une de ses cases. Aucun PDF : la fiche
 * s'affiche et s'imprime avec le tracé.
 *
 * `empreinte` (SHA-256) couvre ce que la fiche disait au moment de signer. La
 * fiche corrigée ensuite n'a plus la même : la signature ne vaut plus, la case
 * se signe à nouveau, et l'ancienne ligne reste au registre.
 */
export const signaturesFiches = pgTable(
  "signatures_fiches",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** Clé de `TYPES_FICHE` : « bon_caisse », « conge »… */
    type: text("type").notNull(),
    /** Identifiant de la fiche, ou sa période quand elle se calcule (tableau de caisse, dossier du mois). */
    fiche: text("fiche").notNull(),
    /** Recopiés au moment de signer : le registre se lit même si la fiche a disparu. */
    numero: text("numero").notNull(),
    titre: text("titre").notNull(),
    lien: text("lien").notNull(),
    empreinte: text("empreinte").notNull(),
    /** Case signée : « comptable », « pdg », « beneficiaire »… et son libellé imprimé. */
    place: text("place").notNull(),
    qualite: text("qualite").notNull(),
    nom: text("nom").notNull(),
    /** Titulaire du poste, quand un autre a signé pour son ordre (« P/o »). */
    pourOrdre: text("pour_ordre"),
    /** Compte du signataire. Nul quand la signature a été recueillie sur place. */
    userId: uuid("user_id"),
    recueillieParUserId: uuid("recueillie_par_user_id"),
    mode: text("mode").notNull(),
    trace: text("trace").notNull(),
    signeLe: timestamp("signe_le", { withTimezone: true }).notNull().defaultNow(),
    adresseIp: text("adresse_ip"),
    appareil: text("appareil"),
    /** Retirée par son auteur, ou remplacée après correction de la fiche. */
    retireeLe: timestamp("retiree_le", { withTimezone: true }),
    motifRetrait: text("motif_retrait"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    uniqueIndex("signatures_fiches_place_unique").on(t.organizationId, t.type, t.fiche, t.place).where(sql`${t.retireeLe} IS NULL`),
    index("signatures_fiches_registre_idx").on(t.organizationId, t.signeLe),
    index("signatures_fiches_signataire_idx").on(t.organizationId, t.userId),
    check("signatures_fiches_mode", sql`${t.mode} IN ('dessinee', 'tapee')`),
    check("signatures_fiches_qui", sql`num_nonnulls(${t.userId}, ${t.recueillieParUserId}) = 1`),
    check("signatures_fiches_retrait_motive", sql`${t.retireeLe} IS NULL OR ${t.motifRetrait} IS NOT NULL`),
  ],
);

/** Une étape du circuit : une case de la fiche, ou `poste:<id>` pour un poste ajouté. */
export type EtapeCircuit = { place: string };

/**
 * Circuit de signature d'un type de fiche : quelles cases, dans quel ordre.
 * Sans ligne, celui de départ s'applique (`circuits.ts`). Le « responsable
 * hiérarchique » n'est pas ici : il se lit dans l'organigramme.
 */
export const circuitsSignature = pgTable(
  "circuits_signature",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    etapes: jsonb("etapes").$type<EtapeCircuit[]>().notNull(),
    /** Chacun attend que la case d'avant soit signée. */
    dansLOrdre: boolean("dans_l_ordre").notNull().default(true),
    regleParUserId: uuid("regle_par_user_id"),
    ...timestamps,
    ...rowVersion,
  },
  (t) => [unique("circuits_signature_unique").on(t.organizationId, t.type)],
);

export type SignatureFiche = typeof signaturesFiches.$inferSelect;
export type Document = typeof documents.$inferSelect;
export type DemandeSignature = typeof demandesSignature.$inferSelect;
export type Signataire = typeof signataires.$inferSelect;
export type ZoneSignature = typeof zonesSignature.$inferSelect;
export type EvenementSignature = typeof evenementsSignature.$inferSelect;
export type ModeSignature = DemandeSignature["mode"];
export type TypeEntiteDocument = NonNullable<Document["entiteType"]>;
export type VisibiliteDocument = Document["visibilite"];
export type StatutSignature = DemandeSignature["statut"];

/**
 * Courrier officiel, rédigé sur le papier à en-tête de l'entreprise.
 *
 * Le module reste une pièce jointe, pas un traitement de texte : un courrier
 * se compose d'un lieu, d'une date, d'un objet, d'un corps en paragraphes et
 * d'un signataire — rien de plus, et c'est la mise en page commune qui en
 * fait une lettre. Le corps est du TEXTE : une ligne, un paragraphe. Aucune
 * balise n'y est interprétée, si bien qu'un courrier ne peut rien injecter
 * dans la page qui l'imprime.
 *
 * Le numéro (COUR-2026-00012) est attribué à la création, dans la transaction
 * qui l'enregistre : une lettre envoyée se cite par sa référence, et deux
 * secrétaires qui créent un courrier au même instant ne doivent pas recevoir
 * la même.
 */
export const courriers = pgTable(
  "courriers",
  {
    id: primaryId(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),

    /** Numéro séquentiel : COUR-2026-00012. */
    numero: text("numero").notNull(),

    /** « Abidjan », imprimé devant la date : « Abidjan, le 16 octobre 2026 ». */
    lieu: text("lieu").notNull(),
    /** Date portée par la lettre, sans heure : celle de la signature, pas de la saisie. */
    dateCourrier: date("date_courrier").notNull(),

    /** Bloc d'adresse, une ligne par ligne imprimée. Facultatif : une note de service n'en a pas. */
    destinataire: text("destinataire"),
    objet: text("objet").notNull(),
    /** Texte brut. Chaque ligne non vide devient un paragraphe. */
    corps: text("corps").notNull(),

    signataire: text("signataire").notNull(),
    fonction: text("fonction"),

    /** Police du texte (`POLICES_COURRIER`). En-tête et pied restent ceux de la charte. */
    police: text("police").notNull().default("montserrat"),
    /** Taille du corps en centièmes de point : 8,65 pt = 865. */
    taillePolice: integer("taille_police").notNull().default(865),

    redigeParUserId: uuid("redige_par_user_id"),

    /** Lu par son auteur, son signataire et ceux à qui il est imputé, personne d'autre. */
    confidentiel: boolean("confidentiel").notNull().default(false),
    /** Le fichier importé (photo, Word, PDF) dont le texte a été tiré. Vide : courrier saisi. */
    originalChemin: text("original_chemin"),
    originalNom: text("original_nom"),
    originalType: text("original_type"),
    /** Le courrier auquel celui-ci répond. */
    enReponseA: uuid("en_reponse_a").references((): AnyPgColumn => courriers.id, { onDelete: "set null" }),

    /** Circuit avant impression et envoi : règles dans `modules/courriers/regles.ts`. */
    statut: text("statut").$type<"brouillon" | "a_verifier" | "a_valider" | "valide">().notNull().default("brouillon"),
    verifieParUserId: uuid("verifie_par_user_id").references(() => users.id, { onDelete: "set null" }),
    verifieLe: timestamp("verifie_le", { withTimezone: true }),
    valideParUserId: uuid("valide_par_user_id").references(() => users.id, { onDelete: "set null" }),
    valideLe: timestamp("valide_le", { withTimezone: true }),
    /** Ce qu'il faut corriger, jusqu'à la prochaine soumission. */
    motifRenvoi: text("motif_renvoi"),

    ...timestamps,
    ...rowVersion,
  },
  (t) => [
    check("courriers_statut", sql`${t.statut} IN ('brouillon', 'a_verifier', 'a_valider', 'valide')`),
    index("courriers_statut_idx").on(t.organizationId, t.statut),
    unique("courriers_numero_unique").on(t.organizationId, t.numero),
    index("courriers_date_idx").on(t.organizationId, t.dateCourrier),
    index("courriers_auteur_idx").on(t.organizationId, t.redigeParUserId),
    check(
      "courriers_police",
      sql`${t.police} IN ('montserrat', 'arial', 'calibri', 'times', 'georgia', 'garamond')`,
    ),
    check("courriers_taille_police", sql`${t.taillePolice} BETWEEN 700 AND 1400`),
  ],
);

export type Courrier = typeof courriers.$inferSelect;
