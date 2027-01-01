/**
 * Schéma de fondation de Maria Suite.
 *
 * Ce dossier ne contient que le socle transverse : entreprises, comptes,
 * droits, numérotation, journal d'audit et synchronisation. Les tables métier
 * (articles, ventes, écritures, employés…) vivent dans leur module respectif,
 * sous src/modules, et sont réexportées ici.
 */
export * from "./_shared";
export * from "./auth";
export * from "./rbac";
export * from "./tenancy";
export * from "./sequences";
export * from "./codes";
export * from "./audit";
export * from "./sync";
export * from "./abonnement";

// ------------------------------------------------------------- modules métier
// L'ordre suit les dépendances : un article pointe vers son fournisseur.
export * from "@/modules/tiers/schema";
export * from "@/modules/catalogue/schema";
export * from "@/modules/stock/schema";
export * from "@/modules/ventes/schema";
export * from "@/modules/ventes/schema-session";
export * from "@/modules/comptabilite/schema";
export * from "@/modules/personnes/schema";
export * from "@/modules/commerciaux/schema";
export * from "@/modules/actifs/schema";
export * from "@/modules/documents/schema";
export * from "@/modules/archives/schema";
export * from "@/modules/taches/schema";
export * from "@/modules/pv/schema";
export * from "@/modules/planning/schema";
export * from "@/modules/meeting/schema";
export * from "@/modules/reglement/schema";
export * from "@/modules/guide/schema";
export * from "@/modules/visiteurs/schema";
export * from "@/modules/courrier/schema";
export * from "@/modules/transmissions/schema";
export * from "@/modules/besoins/schema";
export * from "@/modules/support/schema";
export * from "@/modules/courriers/schema";
export * from "@/modules/prospection/schema";
export * from "@/modules/crm/schema";
export * from "@/modules/activite-commerciale/schema";
export * from "@/modules/projets/terrain-schema";
export * from "@/modules/perdiem/schema";
export * from "@/modules/tresorerie/schema";
export * from "@/modules/tresorerie/plafonds-schema";
export * from "@/modules/ordres-mission/schema";
export * from "@/modules/achats/schema";
export * from "@/modules/budgets/schema";
export * from "@/modules/bilan/schema";
export * from "@/modules/paie/schema";
export * from "@/modules/fiscalite/schema";
export * from "@/modules/missions/schema";
export * from "@/modules/facturation/schema";
export * from "@/modules/fne/schema";
export * from "@/modules/projets/schema";
export * from "@/modules/projets/situations-schema";
export * from "@/modules/projets/dqe-schema";
export * from "@/modules/projets/journal-schema";
export * from "@/modules/projets/planificateur-schema";
export * from "@/modules/projets/visites-schema";
export * from "@/modules/technicien/schema";
export * from "@/modules/magasin/schema";
export * from "@/modules/comptabilite/chantiers-schema";
export * from "@/modules/comptabilite/dossier-schema";
export * from "@/modules/comptabilite/programme-schema";
export * from "@/modules/comptabilite/amortissements-schema";
export * from "@/modules/parc-auto/schema";
export * from "@/modules/parc-informatique/schema";
export * from "@/modules/moyens-generaux/schema";
export * from "@/modules/communication/schema";
export * from "@/modules/messagerie/schema";
export * from "@/modules/prestataires/schema";
export * from "@/modules/consultants/schema";
export * from "@/modules/audit-interne/schema";
export * from "@/modules/marches/schema";
export * from "@/modules/boite-mail/schema";
export * from "@/modules/presences/schema";
export * from "@/modules/enquetes/schema";
export * from "@/modules/securite/schema";
export * from "@/modules/contacts/schema";
export * from "@/modules/calculs/schema";
