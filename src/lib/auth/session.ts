import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { and, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { cookies } from "next/headers";

import { db } from "@/db";
import { memberships, organizations, roles, sessions, users } from "@/db/schema";
import { entreesMasqueesDuRole } from "@/lib/droits/rubriques";
import { newId } from "@/lib/ids";
import { themeDuCompte, type Theme } from "@/lib/theme";
import { adresseAutorisee } from "./identifiants";
import { DELAI_VERROUILLAGE_DEFAUT, MARGE_SERVEUR_MINUTES, sessionEchue, sessionVerrouillee, VERROUILLAGE_AUTOMATIQUE } from "./verrou";

export const COOKIE_SESSION = "maria_session";

// Défini avec les règles du verrou : le navigateur y renvoie aussi.
export { CONNEXION_EXPIREE } from "./verrou";
import { parametre } from "@/lib/parametres";

/**
 * Durée maximale d'une session, activité ou pas. En pratique elle finit bien
 * avant : trente minutes sans activité la ferment (`sessionEchue`).
 */
const dureeSessionJours = (): number => parametre("sessionJours");

/**
 * Empreinte du jeton de session.
 *
 * SHA-256 et non argon2, délibérément. Argon2 est lent par construction, ce qui
 * protège un secret devinable — un mot de passe, un code à six chiffres. Un
 * jeton de 32 octets tirés au hasard n'est pas devinable : le ralentissement
 * n'apporterait rien et coûterait sur chaque requête authentifiée.
 *
 * Ce qui compte ici, c'est que la base ne contienne jamais le jeton en clair.
 * Une fuite de la table `sessions` ne doit permettre d'usurper personne.
 */
function empreinte(jeton: string): string {
  return createHash("sha256").update(jeton).digest("hex");
}

export interface SessionActive {
  sessionId: string;
  userId: string;
  nom: string;
  /** Identifiant de connexion. Nul pour un compte antérieur au passage à l'e-mail. */
  email: string | null;
  /**
   * Mot de passe provisoire à remplacer. Tant qu'il l'est, `exigerSession`
   * ne laisse ouvrir que l'écran de changement.
   */
  doitChangerMotDePasse: boolean;
  organizationId: string | null;
  organizationNom: string | null;
  roleId: string | null;
  /**
   * Clé du rôle dans l'entreprise active — `proprietaire`, `caissier`… C'est
   * elle, et non l'identifiant, qui décide des droits quand le rôle est l'un
   * de ceux que Maria Suite fournit. Voir `src/lib/droits/catalogue.ts`.
   */
  roleCle: string | null;
  /** Créateur de l'entreprise : tous les droits, sans condition. */
  estProprietaire: boolean;
  /**
   * Entrées du menu masquées pour ce compte par l'administrateur (`href`).
   * Toujours vide pour le propriétaire. Voir `cheminMasque`.
   */
  entreesMasquees: readonly string[];
  /**
   * Appareil de cette session, tel qu'il s'est annoncé à l'ouverture.
   *
   * Exposé parce que la caisse en a besoin : c'est lui qui rattache un poste
   * d'encaissement à un terminal, donc qui rend son compteur de tickets sûr
   * quand le réseau manque.
   */
  deviceId: string | null;
  /**
   * Écran voilé après inactivité. La session vit toujours, mais `exigerSession`
   * ne sert plus aucune page avant le mot de passe. Voir `./verrou.ts`.
   */
  verrouillee: boolean;
  /** Minutes sans activité avant le verrou, selon l'entreprise active. */
  delaiVerrouillage: number;
  /** Thème retenu sur le compte, nul s'il n'a jamais été choisi. Voir `src/lib/theme.ts`. */
  theme: Theme | null;
  /** Dernière version de l'application que ce compte a ouverte, nulle s'il n'en a encore ouvert aucune. */
  versionVue: string | null;
}

/**
 * Ouvre une session et dépose le cookie.
 *
 * Le jeton n'existe en clair qu'ici et dans le cookie du client ; la base n'en
 * garde que l'empreinte.
 */
export async function ouvrirSession(
  userId: string,
  contexte: { deviceId?: string; userAgent?: string; ipAddress?: string } = {},
): Promise<void> {
  const jeton = randomBytes(32).toString("base64url");
  const expiration = new Date(
    Date.now() + dureeSessionJours() * 24 * 60 * 60 * 1000,
  );

  await db.insert(sessions).values({
    id: newId(),
    userId,
    tokenHash: empreinte(jeton),
    deviceId: contexte.deviceId ?? null,
    userAgent: contexte.userAgent ?? null,
    ipAddress: contexte.ipAddress ?? null,
    expiresAt: expiration,
  });

  const magasin = await cookies();
  magasin.set(COOKIE_SESSION, jeton, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiration,
  });
}

/**
 * Lit la session courante depuis le cookie.
 *
 * Renvoie null sans distinguer les causes — cookie absent, session expirée,
 * révoquée ou inconnue aboutissent au même résultat : pas de session.
 */
export async function lireSession(): Promise<SessionActive | null> {
  const magasin = await cookies();
  const jeton = magasin.get(COOKIE_SESSION)?.value;
  if (!jeton) return null;

  const lignes = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      nom: users.fullName,
      email: users.email,
      doitChangerMotDePasse: users.mustChangePassword,
      theme: users.theme,
      versionVue: users.versionVue,
      statut: users.status,
      organizationId: sessions.organizationId,
      deviceId: sessions.deviceId,
      derniereActivite: sessions.lastSeenAt,
      verrouilleeLe: sessions.verrouilleeLe,
      maintenueLe: sessions.maintenueLe,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.tokenHash, empreinte(jeton)),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .limit(1);

  const ligne = lignes[0];
  if (!ligne || ligne.statut !== "actif") return null;
  // Trente minutes sans activité : la session prend fin. Révoquée plutôt que
  // seulement refusée, pour que la piste d'audit dise jusqu'à quand elle a vécu.
  if (sessionEchue({ derniereActivite: ligne.derniereActivite, maintenueLe: ligne.maintenueLe, maintenant: new Date() })) {
    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.id, ligne.sessionId), isNull(sessions.revokedAt)));
    return null;
  }
  // Une session ouverte avant la règle des adresses ne lui survit pas.
  if (!adresseAutorisee(ligne.email)) return null;

  // Rattachements actifs de l'utilisateur, tous confondus.
  const rattachements = await db
    .select({
      organizationId: memberships.organizationId,
      nom: organizations.name,
      roleId: memberships.roleId,
      roleCle: roles.key,
      estProprietaire: memberships.isOwner,
      entreesMasquees: memberships.entreesMasquees,
      delaiVerrouillage: organizations.delaiVerrouillageMinutes,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .innerJoin(roles, eq(roles.id, memberships.roleId))
    .where(
      and(eq(memberships.userId, ligne.userId), eq(memberships.status, "actif")),
    );

  /**
   * L'entreprise active se déduit plutôt qu'elle ne se demande.
   *
   * Un exploitant qui n'a qu'une entreprise ne doit jamais avoir à la choisir :
   * lui présenter un sélecteur à une seule ligne est une étape inutile juste
   * après l'inscription. Le choix explicite n'a de sens qu'à partir de deux.
   *
   * Un rattachement révoqué depuis la dernière visite invalide l'entreprise
   * active sans invalider la session : on retombe sur les autres, ou sur aucune.
   */
  let actif = ligne.organizationId
    ? (rattachements.find((r) => r.organizationId === ligne.organizationId) ?? null)
    : null;

  if (!actif && rattachements.length === 1) {
    actif = rattachements[0];
    // Persisté pour ne pas refaire cette déduction à chaque requête.
    await db
      .update(sessions)
      .set({ organizationId: actif.organizationId, updatedAt: new Date() })
      .where(eq(sessions.id, ligne.sessionId));
  }

  const delaiVerrouillage = actif?.delaiVerrouillage ?? DELAI_VERROUILLAGE_DEFAUT;

  return {
    sessionId: ligne.sessionId,
    userId: ligne.userId,
    nom: ligne.nom,
    email: ligne.email,
    doitChangerMotDePasse: ligne.doitChangerMotDePasse,
    organizationId: actif?.organizationId ?? null,
    organizationNom: actif?.nom ?? null,
    roleId: actif?.roleId ?? null,
    roleCle: actif?.roleCle ?? null,
    estProprietaire: actif?.estProprietaire ?? false,
    // Le propriétaire ne se masque rien : l'entreprise est la sienne. Aux
    // autres, les entrées masquées pour leur compte et celles que leur rôle
    // ne voit pas (`RUBRIQUES_RESERVEES`).
    entreesMasquees:
      actif && !actif.estProprietaire
        ? [...new Set([...actif.entreesMasquees, ...entreesMasqueesDuRole(actif.roleCle)])]
        : [],
    deviceId: ligne.deviceId,
    verrouillee: sessionVerrouillee({
      verrouilleeLe: ligne.verrouilleeLe,
      derniereActivite: ligne.derniereActivite,
      delaiMinutes: delaiVerrouillage,
      maintenant: new Date(),
      automatique: VERROUILLAGE_AUTOMATIQUE,
    }),
    delaiVerrouillage,
    theme: themeDuCompte(ligne.theme),
    versionVue: ligne.versionVue,
  };
}

/** Date de la connexion d'avant celle-ci, tous appareils confondus ; nulle à la toute première. */
export async function connexionPrecedente(userId: string, sessionId: string): Promise<Date | null> {
  const [precedente] = await db
    .select({ le: sessions.createdAt })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.id, sessionId)))
    .orderBy(desc(sessions.createdAt))
    .limit(1);
  return precedente?.le ?? null;
}

/**
 * Enregistre un signe de vie du navigateur.
 *
 * Un signe de vie ne DÉVERROUILLE jamais : la mise à jour ne prend que si la
 * session n'est ni voilée ni éteinte depuis plus que le délai. Sans cette
 * condition, bouger la souris devant un écran verrouillé — ou depuis la caisse
 * restée ouverte à côté — rouvrirait la gestion sans mot de passe.
 *
 * Une session trouvée éteinte est verrouillée explicitement au passage : le
 * verrou devient un fait inscrit, plus seulement une déduction de l'heure.
 *
 * Rend vrai si la session est toujours ouverte.
 */
export async function signalerPresence(sessionId: string, delaiMinutes: number): Promise<boolean> {
  const limite = new Date(Date.now() - (delaiMinutes + MARGE_SERVEUR_MINUTES) * 60_000);
  const vivantes = await db
    .update(sessions)
    .set({ lastSeenAt: new Date() })
    .where(
      and(
        eq(sessions.id, sessionId),
        isNull(sessions.verrouilleeLe),
        // Sans verrouillage automatique, un signe de vie tardif ne voile rien.
        VERROUILLAGE_AUTOMATIQUE ? gt(sessions.lastSeenAt, limite) : undefined,
      ),
    )
    .returning({ id: sessions.id });
  if (vivantes.length > 0) return true;
  await verrouillerSessionId(sessionId);
  return false;
}

/**
 * Signe d'un écran exempté du verrou (caisse, salle Meeting) resté affiché.
 *
 * Retient la session contre la déconnexion après inactivité, sans compter
 * comme activité pour le verrou : la gestion se voile toujours à l'heure.
 */
export async function maintenirSessionId(sessionId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ maintenueLe: new Date() })
    .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
}

/** Voile la session. Sans effet si elle l'est déjà : la première heure reste. */
export async function verrouillerSessionId(sessionId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ verrouilleeLe: sql`coalesce(${sessions.verrouilleeLe}, now())` })
    .where(eq(sessions.id, sessionId));
}

/** Lève le voile et repart d'une activité fraîche. Le mot de passe est vérifié par l'appelant. */
export async function deverrouillerSessionId(sessionId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ verrouilleeLe: null, lastSeenAt: new Date() })
    .where(eq(sessions.id, sessionId));
}

/**
 * Ferme la session courante.
 *
 * La ligne est révoquée plutôt que supprimée : savoir qu'une session a existé,
 * depuis quel appareil et jusqu'à quand, fait partie de la piste d'audit.
 */
export async function fermerSession(): Promise<void> {
  const magasin = await cookies();
  const jeton = magasin.get(COOKIE_SESSION)?.value;

  if (jeton) {
    await db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(eq(sessions.tokenHash, empreinte(jeton)));
  }

  magasin.delete(COOKIE_SESSION);
}
