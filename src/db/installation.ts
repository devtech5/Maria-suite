import { randomInt } from "node:crypto";

import { hash } from "@node-rs/argon2";

// Chemin relatif et non alias : ce module sert aussi au script
// `pnpm installer`, que `tsx` lance sans résoudre les alias du tsconfig.
import { ADRESSE_PROPRIETAIRE, motifAdresseRefusee, adresseAutorisee } from "../lib/auth/identifiants";
import { paysDe } from "../lib/pays";
import { PRESETS_ROLES, presetEnService } from "../lib/droits/catalogue";
import { POSTES_DE_DEPART } from "../modules/personnes/postes";
import { SERVICES_SANS_MISSION } from "../modules/ordres-mission/regles";
import { SERVICES_DE_DEPART } from "../modules/personnes/services";

/**
 * Installation de l'entreprise (MARIA GROUP SARL sans autre précision) et de
 * son propriétaire.
 *
 * Partagée entre le script `pnpm installer` et le démarrage du serveur
 * (`MARIA_ADMIN_MOT_DE_PASSE`, voir `demarrage.ts`). Idempotente : relancée,
 * elle ne duplique ni l'entreprise, ni ses rôles, ni le compte.
 */

/** Une requête paramétrée, quel que soit le moteur derrière. */
export type Requete = (texte: string, valeurs?: unknown[]) => Promise<Record<string, string>[]>;

/** Ce qu'il faut savoir d'une entreprise pour l'installer. Le reste se complète dans « Entreprise ». */
export interface EntrepriseAInstaller {
  nom: string;
  slug: string;
  formeJuridique: string | null;
  pays: string;
  devise: string;
  fuseau: string;
  couleurPrimaire: string | null;
  couleurSecondaire: string | null;
  slogan: string | null;
  siteWeb: string | null;
  adresse: string | null;
  telephone: string | null;
  email: string | null;
  rccm: string | null;
  capitalSocial: number | null;
  piedDePage: string | null;
  /** Domaines des adresses du personnel ; vide pour MARIA GROUP, qui a le sien par défaut. */
  domaines: string[];
  tauxTva: number;
  langue: "fr" | "en";
}

/**
 * L'entreprise décrite par l'hébergeur, pour installer un autre client que
 * MARIA GROUP :
 *
 *   · ENTREPRISE_NOM       raison sociale ; absente, c'est MARIA GROUP ;
 *   · ENTREPRISE_PAYS      code à deux lettres (« SN », « FR »), obligatoire ;
 *   · ENTREPRISE_LANGUE    « fr » (par défaut) ou « en » ;
 *   · ENTREPRISE_DOMAINES  domaines des adresses, séparés par des virgules.
 *
 * Devise, fuseau et taux de TVA viennent du pays (`src/lib/pays.ts`).
 */
export function entrepriseDeLEnvironnement(env: Record<string, string | undefined>): EntrepriseAInstaller {
  const nom = env.ENTREPRISE_NOM?.trim();
  if (!nom) return ENTREPRISE;
  const pays = paysDe(env.ENTREPRISE_PAYS?.trim());
  if (!pays) throw new Error(`ENTREPRISE_PAYS « ${env.ENTREPRISE_PAYS ?? ""} » : donnez le code à deux lettres d'un pays connu (CI, SN, FR…).`);
  const langue = env.ENTREPRISE_LANGUE?.trim().toLowerCase() || "fr";
  if (langue !== "fr" && langue !== "en") throw new Error(`ENTREPRISE_LANGUE « ${env.ENTREPRISE_LANGUE ?? ""} » : « fr » ou « en ».`);
  const slug = nom.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!slug || slug === ENTREPRISE.slug) throw new Error(`ENTREPRISE_NOM « ${nom} » ne convient pas.`);
  return {
    nom, slug, formeJuridique: null,
    pays: pays.code, devise: pays.devise, fuseau: pays.fuseau, langue, tauxTva: pays.tauxBp ?? 0,
    couleurPrimaire: null, couleurSecondaire: null, slogan: null, siteWeb: null, adresse: null,
    telephone: null, email: null, rccm: null, capitalSocial: null, piedDePage: null,
    domaines: (env.ENTREPRISE_DOMAINES ?? "").split(",").map((d) => d.trim().toLowerCase().replace(/^@/, "")).filter(Boolean),
  };
}

/** L'entreprise, telle qu'elle naît. Le reste se complète dans « Entreprise ». */
export const ENTREPRISE: EntrepriseAInstaller = {
  nom: "MARIA GROUP SARL",
  slug: "maria-group",
  formeJuridique: "SARL",
  pays: "CI",
  devise: "XOF",
  fuseau: "Africa/Abidjan",
  /** Bleu nuit et or, comme `COULEUR_PAR_DEFAUT` (`src/lib/identite.ts`) et la migration 0058. */
  couleurPrimaire: "#162E49",
  couleurSecondaire: "#BFA169",
  /** Papier à en-tête, comme la migration 0060. */
  slogan: "Ouvrir les horizons, bâtir avec puissance et détermination",
  siteWeb: "www.maria-groupe.com",
  /** Papier à en-tête et pied de page de la fiche MG-SI-01 ; le NCC n'y figure pas encore. */
  adresse: "Cocody Angré 7e tranche, cour des comptes",
  telephone: "+225 27 22 63 98 / 07 04 61 74 74",
  email: "hello@maria-groupe.com",
  rccm: "N° CI-TDI-01-2026-B12-00406",
  capitalSocial: 10_000_000,
  piedDePage: "Siège social : Yamoussoukro, quartier Kami CAFOP",
  domaines: [],
  tauxTva: 1800,
  langue: "fr",
};

/**
 * Modules coupés à la naissance de l'entreprise : MARIA GROUP SARL ne tient ni
 * stock de marchandises ni enquêtes à son installation. Le propriétaire en
 * rallume un depuis « Utilisateurs › Modules » ; l'installation, relancée, ne
 * le recoupe pas. Commerce, restauration, hôtellerie, réservations,
 * billetterie, point de vente mobile money et caisse ont été retirés de la
 * plateforme (migration 0074) : il n'y a plus rien à couper.
 */
export const MODULES_COUPES_A_LA_NAISSANCE = ["enquetes", "stock"] as const;

/** Propriétaire et super administrateur du logiciel. */
export const PROPRIETAIRE = ADRESSE_PROPRIETAIRE;

/** L'adresse du propriétaire : celle de l'hébergeur, obligatoire hors de MARIA GROUP. */
export function proprietaireDeLEnvironnement(env: Record<string, string | undefined>): string {
  const email = env.MARIA_ADMIN_EMAIL?.trim();
  if (!email && env.ENTREPRISE_NOM?.trim()) throw new Error("MARIA_ADMIN_EMAIL est obligatoire avec ENTREPRISE_NOM : l'adresse du propriétaire chez le client.");
  return email || PROPRIETAIRE;
}

export interface OptionsInstallation {
  email: string;
  nom: string;
  /** Mot de passe provisoire. Tiré au hasard s'il manque et qu'il en faut un. */
  motDePasse?: string;
  /** L'entreprise à installer ; MARIA GROUP sans elle. */
  entreprise?: EntrepriseAInstaller;
  /** Remplace le mot de passe d'un compte existant. Sans lui, il n'y est pas touché. */
  reinitialiser?: boolean;
}

export interface ResultatInstallation {
  email: string;
  /** Le mot de passe posé, ou `null` si le compte existait et n'a pas été touché. */
  motDePasse: string | null;
}

/**
 * Crée l'entreprise, ses rôles préréglés et le propriétaire.
 *
 * Le mot de passe posé est provisoire : la première connexion exige de le
 * changer. Lève si la base porte déjà une autre entreprise — c'est le signe
 * qu'on vise la mauvaise base.
 */
export async function installerEntreprise(
  requete: Requete,
  options: OptionsInstallation,
): Promise<ResultatInstallation> {
  const societe = options.entreprise ?? ENTREPRISE;
  const email = options.email.trim().toLowerCase();
  if (!email.includes("@")) throw new Error(`Adresse du propriétaire invalide : « ${email} ».`);
  if (societe === ENTREPRISE && !adresseAutorisee(email)) throw new Error(`Adresse du propriétaire refusée : « ${email} ». ${motifAdresseRefusee()}`);

  const autres = await requete(`select name from organizations where slug <> $1 limit 1`, [societe.slug]);
  if (autres.length > 0) {
    throw new Error(
      `La base porte déjà une autre entreprise (« ${autres[0].name} »). ` +
        `Une installation ne sert qu'une entreprise, ici ${societe.nom} : vérifiez DATABASE_URL.`,
    );
  }

  const [entreprise] = await requete(
    `insert into organizations (name, slug, legal_form, country_code, currency, timezone, couleur_documents, couleur_secondaire, slogan, site_web, address, phone, email, rccm, capital_social, pied_de_page, domaines_email, taux_tva_defaut, langue, status)
    values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, 'actif')
    on conflict (slug) do update set status = 'actif'
    returning id`,
    [
      societe.nom,
      societe.slug,
      societe.formeJuridique,
      societe.pays,
      societe.devise,
      societe.fuseau,
      societe.couleurPrimaire,
      societe.couleurSecondaire,
      societe.slogan,
      societe.siteWeb,
      societe.adresse,
      societe.telephone,
      societe.email,
      societe.rccm,
      societe.capitalSocial,
      societe.piedDePage,
      societe.domaines,
      societe.tauxTva,
      societe.langue,
    ],
  );

  // Les postes de travail, une seule fois : sur une entreprise qui en a déjà,
  // un poste renommé ou retiré ne doit pas revenir à chaque installation.
  await requete(
    `insert into postes (organization_id, libelle, ordre)
    select $1, p.libelle, p.ordre
    from unnest($2::text[]) with ordinality as p(libelle, ordre)
    where not exists (select 1 from postes where organization_id = $1)`,
    [entreprise.id, [...POSTES_DE_DEPART]],
  );

  // Les services, une seule fois, comme les postes ; puis chaque poste de
  // départ rejoint le sien, sans déplacer un poste déjà rangé.
  await requete(
    `insert into services (organization_id, code, libelle, pole, mission, ordre, ordres_mission)
    select $1, s.code, s.libelle, s.pole, s.mission, s.ordre, s.code <> all($6::text[])
    from unnest($2::text[], $3::text[], $4::text[], $5::text[]) with ordinality as s(code, libelle, pole, mission, ordre)
    where not exists (select 1 from services where organization_id = $1)`,
    [
      entreprise.id,
      SERVICES_DE_DEPART.map((x) => x.code),
      SERVICES_DE_DEPART.map((x) => x.libelle),
      SERVICES_DE_DEPART.map((x) => x.pole),
      SERVICES_DE_DEPART.map((x) => x.mission),
      [...SERVICES_SANS_MISSION],
    ],
  );
  const rattachements = SERVICES_DE_DEPART.flatMap((x) => x.postes.map((poste) => ({ poste, code: x.code })));
  await requete(
    `update postes p set service_id = s.id
    from unnest($2::text[], $3::text[]) as r(poste, code)
    join services s on s.code = r.code and s.organization_id = $1
    where p.organization_id = $1 and p.service_id is null and lower(p.libelle) = lower(r.poste)`,
    [entreprise.id, rattachements.map((r) => r.poste), rattachements.map((r) => r.code)],
  );

  // Les rôles préréglés, comme dans toute entreprise : un comptable ne voit
  // pas la paie qu'il ne prépare pas. Ceux d'un métier coupé à la naissance
  // — caissier, serveur, réceptionniste… — ne sont pas créés.
  for (const preset of PRESETS_ROLES) {
    if (!presetEnService(preset, MODULES_COUPES_A_LA_NAISSANCE)) continue;
    await requete(
      `insert into roles (organization_id, key, name, description, is_system)
      values ($1, $2, $3, $4, true)
      on conflict (organization_id, key) do nothing`,
      [entreprise.id, preset.cle, preset.nom, preset.description],
    );
  }

  for (const cle of MODULES_COUPES_A_LA_NAISSANCE) {
    await requete(
      `insert into organization_modules (organization_id, module_key, enabled)
      values ($1, $2, false)
      on conflict (organization_id, module_key) do nothing`,
      [entreprise.id, cle],
    );
  }

  const [proprietaire] = await requete(
    `select id from roles where organization_id = $1 and key = 'proprietaire'`,
    [entreprise.id],
  );

  const [existant] = await requete(`select id from users where email = $1`, [email]);
  let motDePasse: string | null = null;
  let userId: string;

  if (existant && !options.reinitialiser) {
    userId = existant.id;
  } else {
    motDePasse = options.motDePasse || motDePasseAuHasard();
    const [utilisateur] = await requete(
      `insert into users (email, full_name, password_hash, must_change_password)
      values ($1, $2, $3, true)
      on conflict (email) do update set
        password_hash = excluded.password_hash,
        must_change_password = true,
        totp_secret_chiffre = null,
        totp_actif_le = null,
        totp_dernier_pas = null,
        codes_secours_hash = '{}',
        failed_logins = 0,
        locked_until = null
      returning id`,
      [email, options.nom, await hash(motDePasse)],
    );
    userId = utilisateur.id;
  }

  await requete(
    `insert into memberships (organization_id, user_id, role_id, status, is_owner, joined_at)
    values ($1, $2, $3, 'actif', true, now())
    on conflict (organization_id, user_id) do update set
      role_id = excluded.role_id,
      status = 'actif',
      is_owner = true`,
    [entreprise.id, userId, proprietaire.id],
  );

  return { email, motDePasse };
}

/** Quatre groupes de quatre caractères, sans les signes qu'on confond (0/o, 1/l/i). */
function motDePasseAuHasard(): string {
  return Array.from({ length: 4 }, () =>
    Array.from({ length: 4 }, () => "abcdefghjkmnpqrstuvwxyz23456789"[randomInt(0, 31)]).join(""),
  ).join("-");
}
