import { existsSync, renameSync } from "node:fs";
import { join } from "node:path";

import type { Requete } from "./installation";

/**
 * Effacement des données d'essai, avant la mise en service réelle.
 *
 * Ce qui RESTE : l'entreprise et son identité, les comptes et leurs droits,
 * les modules ouverts, les référentiels et les réglages — ce que
 * l'installation a posé ou que l'administration a réglé. Ce qui PART : tout
 * le reste, c'est-à-dire toute donnée saisie à l'usage (salariés, tiers,
 * articles, pièces, écritures, congés, visites, courrier, projets…), avec
 * l'historique et la numérotation, qui repart de 1.
 *
 * La liste est celle des tables GARDÉES, pas celle des tables effacées : une
 * table métier ajoutée plus tard est une donnée d'usage, et s'efface. Une
 * nouvelle table de réglage s'ajoute ici.
 */
export const TABLES_GARDEES = [
  // Socle : l'entreprise, les comptes, les droits, les modules.
  "organizations",
  "users",
  "memberships",
  "roles",
  "role_permissions",
  "permissions",
  "sessions",
  "verification_codes",
  "organization_modules",
  "acces_modules",
  "acces_modules_roles",
  "acces_bilan",
  // Référentiels de l'installation.
  "postes",
  "services",
  // Réglages.
  "reglages_presence",
  "horaires_presence",
  "reglages_calculs",
  "circuits_signature",
  // Le raccordement à la DGI et sa clé : un réglage, pas une donnée d'essai.
  "reglages_fne",
  // Les clients reliés au support et leur clé : un réglage.
  "installations_clientes",
  // La bibliothèque d'ouvrages : des prix unitaires de l'entreprise, pas des données d'essai.
  "ouvrages",
  "parametres_paie",
  // La règle d'impôt sur les bénéfices et son attestation par le comptable.
  "parametres_fiscaux",
  "jours_feries",
  // Les notes qui les ont décidés : un férié pointe vers la sienne.
  "notes_service",
  "horaires_planning",
  // À qui est l'agenda de direction, et les semaines réutilisables.
  "reglages_agenda",
  "programmes_agenda",
  // Les totaux d'un exercice passé, saisis pour servir de comparaison.
  "bilans_reference",
  "baremes_perdiem",
  "taches_colonnes",
  "comptes_courriel",
  // Installations : points d'accueil, sites et caméras.
  "accueils",
  "accueils_agents",
  "sites_securite",
  "cameras",
  // Règlement intérieur et guide : le texte et qui l'a lu.
  "reglement_versions",
  "reglement_acceptations",
  "guide_lectures",
  "guide_quiz",
] as const;

export interface PlanEffacement {
  organisation: { id: string; nom: string };
  /** Tables effacées et leur nombre de lignes, les plus remplies d'abord. */
  effacees: { table: string; lignes: number }[];
  gardees: string[];
}

/** Tables du schéma public, avec ou sans `organization_id`. */
async function tablesDuSchema(requete: Requete): Promise<{ table: string; organisee: boolean }[]> {
  const lignes = await requete(
    `select t.table_name as table,
            exists (select 1 from information_schema.columns c
                    where c.table_schema = 'public' and c.table_name = t.table_name and c.column_name = 'organization_id') as organisee
     from information_schema.tables t
     where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
     order by t.table_name`,
  );
  return lignes.map((l) => ({ table: l.table, organisee: String(l.organisee) === "true" }));
}

/**
 * Ce que l'effacement ferait, sans rien toucher. Refuse une base qui porte
 * plusieurs entreprises : l'outil vide des tables entières, il n'a de sens
 * que pour l'entreprise unique.
 */
export async function planEffacement(requete: Requete): Promise<PlanEffacement> {
  const orgs = await requete(`select id, name from organizations`);
  if (orgs.length !== 1) throw new Error(`La base porte ${orgs.length} entreprises : l'effacement n'agit que sur une base à entreprise unique.`);

  const gardees = new Set<string>(TABLES_GARDEES);
  const tables = await tablesDuSchema(requete);
  // Seules les tables d'entreprise s'effacent ; celles sans `organization_id`
  // (comptes, catalogue des droits) sont du socle.
  const aEffacer = tables.filter((t) => t.organisee && !gardees.has(t.table)).map((t) => t.table);

  // Une table gardée qui pointe vers une table effacée perdrait ses lignes
  // (cascade) ou bloquerait l'effacement : mieux vaut refuser avant.
  const liens = await requete(
    `select distinct tc.table_name as source, ccu.table_name as cible
     from information_schema.table_constraints tc
     join information_schema.constraint_column_usage ccu on ccu.constraint_name = tc.constraint_name and ccu.table_schema = tc.table_schema
     where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public'`,
  );
  const effacees = new Set(aEffacer);
  const bloquants = liens.filter((l) => !effacees.has(l.source) && effacees.has(l.cible));
  if (bloquants.length > 0) {
    throw new Error(`Des tables gardées pointent vers des tables effacées : ${bloquants.map((b) => `${b.source} → ${b.cible}`).join(", ")}.`);
  }

  const comptes: { table: string; lignes: number }[] = [];
  for (const table of aEffacer) {
    const [{ n }] = await requete(`select count(*)::int as n from "${table}"`);
    comptes.push({ table, lignes: Number(n) });
  }
  comptes.sort((a, b) => b.lignes - a.lignes || a.table.localeCompare(b.table));

  return {
    organisation: { id: orgs[0].id, nom: orgs[0].name },
    effacees: comptes,
    gardees: tables.filter((t) => !effacees.has(t.table)).map((t) => t.table),
  };
}

/**
 * Efface en une seule instruction, donc tout ou rien : `TRUNCATE` sans
 * cascade, sur la liste entière. PostgreSQL refuse si une table hors de la
 * liste en dépend, ce que `planEffacement` a déjà vérifié.
 */
export async function effacerDonnees(requete: Requete, plan: PlanEffacement): Promise<number> {
  const tables = plan.effacees.map((t) => `"${t.table}"`);
  if (tables.length > 0) await requete(`truncate table ${tables.join(", ")}`);
  // Témoin : interdit désormais l'effacement au démarrage (voir plus bas).
  await requete(`update organizations set donnees_effacees_le = now() where id = $1`, [plan.organisation.id]);
  return plan.effacees.reduce((s, t) => s + t.lignes, 0);
}

/**
 * Met de côté les pièces jointes de l'entreprise : le dossier est RENOMMÉ
 * (`<id>.efface-<date>`), pas détruit, et plus rien ne le lit. À supprimer à
 * la main une fois la reprise vérifiée. Rend le nouveau chemin, ou `null`
 * s'il n'y avait aucun dossier.
 */
export function mettreDeCoteFichiers(racine: string, organisationId: string, maintenant = new Date()): string | null {
  const dossier = join(racine, organisationId);
  if (!existsSync(dossier)) return null;
  const cote = `${dossier}.efface-${maintenant.toISOString().slice(0, 19).replace(/[-:T]/g, "")}`;
  renameSync(dossier, cote);
  return cote;
}

export type IssueEffacementAuDemarrage =
  | { genre: "efface"; lignes: number; fichiers: string | null }
  | { genre: "refuse"; motif: string };

/**
 * Effacement des données d'essai au démarrage, quand aucun terminal
 * n'atteint le conteneur : `EFFACER_DONNEES_CONFIRMATION` porte la raison
 * sociale exacte, le redéploiement fait le reste.
 *
 * UNE SEULE FOIS : refusé dès que `organizations.donnees_effacees_le` est
 * renseigné, ce que fait tout effacement, celui-ci comme celui du terminal.
 * Une variable oubliée dans l'hébergeur ne vide donc jamais la base à un
 * redémarrage suivant, quand les vraies données y sont entrées.
 */
export async function effacerAuDemarrage(
  requete: Requete,
  { confirmation, racineFichiers }: { confirmation: string; racineFichiers?: string },
): Promise<IssueEffacementAuDemarrage> {
  const [org] = await requete(`select name, donnees_effacees_le from organizations`);
  if (org?.donnees_effacees_le) {
    return { genre: "refuse", motif: `Données déjà effacées le ${new Date(org.donnees_effacees_le).toISOString()} : l'effacement au démarrage ne se fait qu'une fois. Retirer EFFACER_DONNEES_CONFIRMATION.` };
  }
  const plan = await planEffacement(requete);
  if (confirmation.trim() !== plan.organisation.nom) {
    return { genre: "refuse", motif: `Confirmation « ${confirmation} » différente de la raison sociale « ${plan.organisation.nom} ». Rien n'a été touché.` };
  }
  const lignes = await effacerDonnees(requete, plan);
  const fichiers = racineFichiers ? mettreDeCoteFichiers(racineFichiers, plan.organisation.id) : null;
  return { genre: "efface", lignes, fichiers };
}
