"use server";

import { and, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import {
  accesModules,
  accesModulesRoles,
  auditLogs,
  employees,
  memberships,
  organizationModules,
  roles,
  sessions,
  users,
} from "@/db/schema";
import { exigerEntreprise } from "@/lib/auth/dal";
import { motifAdresseRefusee, adresseAutorisee, normaliserEmail } from "@/lib/auth/identifiants";
import { collaborateursSansAcces, compteExclusifA, rattachementDe } from "@/lib/auth/membres";
import { SANS_DOUBLE } from "@/lib/auth/double-verification";
import { genererMotDePasseProvisoire, hacherMotDePasse } from "@/lib/auth/mot-de-passe";
import { droitsDuRoleId } from "@/lib/auth/roles";
import { droitsHorsPortee } from "@/lib/droits/catalogue";
import { estRoleAssocie } from "@/lib/droits/rubriques";
import { auditFerme, bilanFerme, droitsDuRoleCourant, exigerDroit, refusDroit } from "@/lib/droits/garde";
import { newId } from "@/lib/ids";
import { TOUTES_LES_ENTREES, entreeMasquable } from "@/lib/navigation";
import { getModule } from "@/modules/registry";
import { estDoublon } from "@/lib/erreurs-pg";

/**
 * Refus d'attribuer un rôle plus large que ses propres droits, ou null.
 * Le propriétaire détient tout : il attribue tout rôle.
 */
async function refusRoleHorsPortee(organizationId: string, roleId: string, nom: string): Promise<string | null> {
  const [detenus, duRole] = [await droitsDuRoleCourant(), await droitsDuRoleId(organizationId, roleId)];
  // La PDG lui a fermé le bilan : il ne l'ouvre pas à un autre, ni à lui-même sous un autre compte.
  if (duRole.includes("bilan.consulter") && (await bilanFerme())) return `La PDG vous a retiré le bilan : vous ne pouvez pas attribuer le rôle « ${nom} », qui l'ouvre.`;
  if (duRole.includes("audit.consulter") && (await auditFerme())) return `La PDG vous a retiré l'audit interne : vous ne pouvez pas attribuer le rôle « ${nom} », qui l'ouvre.`;
  const manquants = droitsHorsPortee(detenus, duRole);
  if (manquants.length === 0) return null;
  return `Le rôle « ${nom} » ouvre des droits que vous n'avez pas : seul qui les détient tous peut l'attribuer.`;
}

export interface EtatMembre {
  erreur?: string;
  /** Nom du membre ajouté — sert à confirmer sans recharger la liste. */
  ajoute?: string;
  /**
   * Mot de passe provisoire, montré UNE fois au responsable pour qu'il le
   * remette à la personne. Il n'est stocké nulle part en clair.
   */
  motDePasse?: string;
  email?: string;
}

/** Un associé n'est pas un salarié : son nom se saisit, sans fiche au personnel. */
const schemaAssocie = z.object({
  nom: z.string().trim().min(2, "Indiquez le nom de l'associé.").max(120, "Ce nom est trop long."),
  email: z.string().trim().min(1, "Indiquez une adresse e-mail."),
  roleId: z.uuid("Choisissez un rôle."),
});

const schemaAjout = z.object({
  employeeId: z.uuid("Choisissez la personne dans le personnel."),
  email: z.string().trim().min(1, "Indiquez une adresse e-mail."),
  roleId: z.uuid("Choisissez un rôle."),
});

/**
 * Donne accès au logiciel à quelqu'un.
 *
 * L'accès est ouvert tout de suite : le gérant crée le compte de son caissier
 * devant lui. Un compte neuf reçoit un mot de passe PROVISOIRE, affiché une
 * fois au gérant, que la personne doit remplacer à sa première connexion.
 *
 * Une adresse déjà connue est simplement rattachée : son mot de passe ne
 * change pas, et rien n'est affiché. Sans cette règle, donner un accès à
 * quelqu'un qui a déjà un compte reviendrait à en prendre le contrôle.
 *
 * Seul le rôle « Associé(e) » s'ouvre sans fiche au personnel (`sansFiche`) :
 * un associé ne compte ni dans l'effectif, ni dans les présences, ni dans les
 * rapports attendus.
 */
export async function ajouterMembre(
  _precedent: EtatMembre,
  donnees: FormData,
): Promise<EtatMembre> {
  const session = await exigerEntreprise();

  const refus = await refusDroit("organisation.membre.gerer");
  if (refus) return refus;

  const sansFiche = donnees.get("sansFiche") === "1";
  const champs = { email: donnees.get("email"), roleId: donnees.get("roleId") };
  const analyse = sansFiche
    ? schemaAssocie.safeParse({ ...champs, nom: donnees.get("nom") })
    : schemaAjout.safeParse({ ...champs, employeeId: donnees.get("employeeId") });

  if (!analyse.success) return { erreur: analyse.error.issues[0].message };

  const email = normaliserEmail(analyse.data.email);
  if (!email) return { erreur: "Adresse e-mail invalide." };
  if (!adresseAutorisee(email)) return { erreur: motifAdresseRefusee() };

  // Un collaborateur vient du personnel, jamais d'un nom saisi : son compte se
  // rattache à sa fiche, et c'est ce lien qui lui ouvre son espace. La fiche
  // est relue ici, l'identifiant venant du navigateur.
  let fiche: { id: string | null; nom: string };
  if ("nom" in analyse.data) {
    fiche = { id: null, nom: analyse.data.nom };
  } else {
    const [trouvee] = await db
      .select({ id: employees.id, nom: employees.nom })
      .from(employees)
      .where(
        and(
          eq(employees.id, analyse.data.employeeId),
          eq(employees.organizationId, session.organizationId),
          eq(employees.actif, true),
          isNull(employees.deletedAt),
        ),
      );
    if (!trouvee) return { erreur: "Ce collaborateur n'est pas dans le personnel en poste." };
    if (!(await collaborateursSansAcces(session.organizationId)).some((c) => c.employeeId === trouvee.id)) {
      return { erreur: `${trouvee.nom} a déjà un accès au logiciel.` };
    }
    fiche = trouvee;
  }

  // Le rôle vient du navigateur : il doit appartenir à cette entreprise, sinon
  // un identifiant deviné donnerait les droits d'un rôle d'ailleurs.
  const [role] = await db
    .select({ id: roles.id, cle: roles.key, nom: roles.name })
    .from(roles)
    .where(
      and(eq(roles.id, analyse.data.roleId), eq(roles.organizationId, session.organizationId), isNull(roles.deletedAt)),
    );

  if (!role) return { erreur: "Ce rôle n'existe pas dans cette entreprise." };

  // L'écran ne le propose pas ; l'action le refuse quand même. Une action
  // serveur est une route HTTP, et l'identifiant du rôle vient du navigateur.
  if (role.cle === "proprietaire") {
    return { erreur: "Le rôle de propriétaire ne s'attribue pas." };
  }
  if (sansFiche && !estRoleAssocie(role.cle)) {
    return { erreur: "Seul un associé reçoit un accès sans fiche au personnel." };
  }
  const horsPortee = await refusRoleHorsPortee(session.organizationId, role.id, role.nom);
  if (horsPortee) return { erreur: horsPortee };

  let provisoire: string | undefined;

  try {
    const [existant] = await db
      .select({ id: users.id, aUnMotDePasse: sql<boolean>`${users.passwordHash} is not null` })
      .from(users)
      .where(eq(users.email, email));

    // Un compte déjà rattaché à une AUTRE fiche du personnel ne se rattache
    // pas à celle-ci : deux collaborateurs ne partagent pas un espace.
    if (existant) {
      const [autre] = await db
        .select({ nom: employees.nom })
        .from(employees)
        .where(
          and(
            eq(employees.organizationId, session.organizationId),
            eq(employees.userId, existant.id),
            fiche.id ? ne(employees.id, fiche.id) : undefined,
            isNull(employees.deletedAt),
          ),
        );
      if (autre) return { erreur: `Cette adresse est déjà celle du compte de ${autre.nom}.` };
    }

    // Un accès supprimé se rouvre plutôt qu'il ne se recrée : le rattachement
    // garde son identifiant, et l'historique de la personne la retrouve.
    const [supprime] = existant
      ? await db
          .select({ id: memberships.id })
          .from(memberships)
          .where(
            and(
              eq(memberships.organizationId, session.organizationId),
              eq(memberships.userId, existant.id),
              isNotNull(memberships.deletedAt),
            ),
          )
      : [];

    // Un compte neuf, ou un compte dont la suppression a effacé le mot de
    // passe, reçoit un mot de passe provisoire. Le second cas seulement s'il
    // n'a d'accès nulle part ailleurs : sinon ce serait entrer chez le voisin.
    const sansMotDePasse =
      existant && !existant.aUnMotDePasse && (await compteExclusifA(session.organizationId, existant.id));

    // Le hachage se fait hors transaction : Argon2 prend ses cinquante
    // millisecondes, une connexion du pooler n'a pas à les attendre.
    let empreinte: string | undefined;
    if (!existant || sansMotDePasse) {
      provisoire = genererMotDePasseProvisoire();
      empreinte = await hacherMotDePasse(provisoire);
    }

    await db.transaction(async (tx) => {
      let userId = existant?.id;

      if (!userId) {
        userId = newId();
        await tx.insert(users).values({
          id: userId,
          email,
          fullName: fiche.nom,
          passwordHash: empreinte,
          mustChangePassword: true,
        });
      } else if (sansMotDePasse) {
        await tx
          .update(users)
          .set({ passwordHash: empreinte, mustChangePassword: true, failedLogins: 0, lockedUntil: null, updatedAt: new Date() })
          .where(eq(users.id, userId));
      }

      if (supprime) {
        await tx
          .update(memberships)
          .set({ roleId: role.id, status: "actif", deletedAt: null, joinedAt: new Date(), updatedAt: new Date() })
          .where(eq(memberships.id, supprime.id));
      } else {
        await tx.insert(memberships).values({
          id: newId(),
          organizationId: session.organizationId,
          userId,
          roleId: role.id,
          status: "actif",
          isOwner: false,
          joinedAt: new Date(),
        });
      }

      if (fiche.id) {
        await tx
          .update(employees)
          .set({ userId, updatedAt: new Date() })
          .where(eq(employees.id, fiche.id));
      }

      await tx.insert(auditLogs).values({
        id: newId(),
        organizationId: session.organizationId,
        userId: session.userId,
        action: "membre.ajouter",
        entityType: "membership",
        entityId: userId,
        after: { email, nom: fiche.nom, employeeId: fiche.id, role: role.nom, compteCree: !existant },
      });
    });
  } catch (erreur) {
    // 23505 : violation d'unicité. Ici, un rattachement déjà existant entre
    // cette personne et cette entreprise.
    if (estDoublon(erreur)) {
      return { erreur: "Cette personne a déjà un accès à cette entreprise." };
    }
    throw erreur;
  }

  revalidatePath("/membres");
  return { ajoute: fiche.nom, email, motDePasse: provisoire };
}

export type ResultatReinitialisation =
  | { ok: true; email: string; motDePasse: string }
  | { ok: false; message: string };

/**
 * Redonne un mot de passe provisoire à un membre qui a oublié le sien.
 *
 * Refusé pour le propriétaire, pour soi-même (l'écran « Mot de passe » sert à
 * cela) et pour un compte qui a un accès dans une AUTRE entreprise : le
 * responsable d'ici n'a pas à pouvoir entrer chez le voisin.
 *
 * Les sessions ouvertes du membre sont fermées : un mot de passe réinitialisé
 * l'est souvent parce qu'un appareil a changé de mains.
 */
export async function reinitialiserMotDePasse(
  membershipId: string,
): Promise<ResultatReinitialisation> {
  const session = await exigerEntreprise();

  const refus = await refusDroit("organisation.membre.gerer");
  if (refus) return { ok: false, message: refus.erreur };

  const rattachement = await rattachementDe(session.organizationId, membershipId);
  if (!rattachement) return { ok: false, message: "Membre introuvable." };

  if (rattachement.proprietaire) {
    return { ok: false, message: "Le mot de passe du propriétaire ne se réinitialise pas ici." };
  }
  if (rattachement.userId === session.userId) {
    return { ok: false, message: "Changez votre propre mot de passe depuis l'écran « Mot de passe »." };
  }
  if (!(await compteExclusifA(session.organizationId, rattachement.userId))) {
    return {
      ok: false,
      message:
        "Ce compte a aussi un accès dans une autre entreprise : seule la personne peut changer son mot de passe.",
    };
  }

  const [compte] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, rattachement.userId));

  if (!compte?.email) {
    return { ok: false, message: "Ce compte n'a pas d'adresse e-mail : il ne peut pas se connecter." };
  }

  const provisoire = genererMotDePasseProvisoire();
  const empreinte = await hacherMotDePasse(provisoire);

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        passwordHash: empreinte,
        // Téléphone perdu, codes de secours aussi : le nouveau mot de passe
        // remis en main propre repart sans double vérification.
        ...SANS_DOUBLE,
        mustChangePassword: true,
        failedLogins: 0,
        lockedUntil: null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, rattachement.userId));

    await tx
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.userId, rattachement.userId), isNull(sessions.revokedAt)));

    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId: session.organizationId,
      userId: session.userId,
      action: "membre.mot_de_passe",
      entityType: "membership",
      entityId: rattachement.userId,
      after: { email: compte.email },
    });
  });

  return { ok: true, email: compte.email, motDePasse: provisoire };
}

/**
 * Change le rôle d'un membre.
 *
 * Le propriétaire est intouchable : son rôle est la seule garantie qu'il
 * restera quelqu'un pour administrer l'entreprise. Sans cette règle, un gérant
 * pourrait rétrograder celui à qui le commerce appartient.
 */
export async function changerRoleMembre(donnees: FormData): Promise<void> {
  const session = await exigerDroit("organisation.membre.gerer");

  const membershipId = String(donnees.get("membershipId") ?? "");
  const roleId = String(donnees.get("roleId") ?? "");

  const rattachement = await rattachementDe(session.organizationId, membershipId);
  if (!rattachement || rattachement.roleId === roleId) return;

  if (rattachement.proprietaire) {
    throw new Error("Le rôle du propriétaire ne se change pas.");
  }

  // Se rétrograder soi-même reviendrait à se fermer la porte, sans personne
  // pour la rouvrir si l'on était le seul à tenir ce droit.
  if (rattachement.userId === session.userId) {
    throw new Error("On ne change pas son propre rôle.");
  }

  const [role] = await db
    .select({ id: roles.id, cle: roles.key, nom: roles.name })
    .from(roles)
    .where(and(eq(roles.id, roleId), eq(roles.organizationId, session.organizationId), isNull(roles.deletedAt)));

  if (!role) return;

  if (role.cle === "proprietaire") {
    throw new Error("Le rôle de propriétaire ne s'attribue pas.");
  }
  const horsPortee = await refusRoleHorsPortee(session.organizationId, role.id, role.nom);
  if (horsPortee) throw new Error(horsPortee);

  await db.transaction(async (tx) => {
    await tx
      .update(memberships)
      .set({ roleId: role.id, updatedAt: new Date() })
      .where(eq(memberships.id, membershipId));

    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId: session.organizationId,
      userId: session.userId,
      action: "membre.role",
      entityType: "membership",
      entityId: rattachement.userId,
      after: { role: role.nom },
    });
  });

  revalidatePath("/membres");
}

/**
 * Suspend un accès, ou le rétablit.
 *
 * Suspendre se défait d'un clic. Supprimer (`supprimerMembre`, propriétaire
 * seulement) retire la personne de la liste, sans effacer l'historique de qui
 * a encaissé, saisi, corrigé.
 */
export async function changerStatutMembre(donnees: FormData): Promise<void> {
  const session = await exigerDroit("organisation.membre.gerer");

  const membershipId = String(donnees.get("membershipId") ?? "");
  const suspendre = donnees.get("suspendre") === "1";

  const rattachement = await rattachementDe(session.organizationId, membershipId);
  if (!rattachement) return;

  if (rattachement.proprietaire) {
    throw new Error("L'accès du propriétaire ne se coupe pas.");
  }

  if (rattachement.userId === session.userId) {
    throw new Error("On ne coupe pas son propre accès.");
  }

  const statut = suspendre ? "suspendu" : "actif";

  await db.transaction(async (tx) => {
    await tx
      .update(memberships)
      .set({ status: statut, updatedAt: new Date() })
      .where(eq(memberships.id, membershipId));

    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId: session.organizationId,
      userId: session.userId,
      action: "membre.statut",
      entityType: "membership",
      entityId: rattachement.userId,
      after: { statut },
    });
  });

  revalidatePath("/membres");
}

/**
 * Supprime l'accès d'un utilisateur. Réservé au propriétaire.
 *
 * La suppression est logique : le rattachement reste en base, marqué
 * `deleted_at`. Les pièces qu'il a saisies, encaissées ou validées gardent
 * leur auteur, et le journal reste lisible. La personne disparaît de la liste
 * des utilisateurs, ne peut plus se connecter à l'entreprise, et ses sessions
 * ouvertes sont fermées.
 *
 * Si le compte n'a d'accès nulle part ailleurs, son mot de passe est effacé :
 * il ne s'ouvre plus du tout. Lui redonner un accès plus tard (même adresse)
 * rouvre le même rattachement avec un nouveau mot de passe provisoire.
 *
 * Ni le propriétaire ni soi-même ne se suppriment.
 */
export async function supprimerMembre(membershipId: string): Promise<ResultatAcces> {
  const session = await exigerEntreprise();
  if (!session.estProprietaire) {
    return { ok: false, message: "Seul le propriétaire supprime un utilisateur." };
  }

  const rattachement = await rattachementDe(session.organizationId, membershipId);
  if (!rattachement) return { ok: false, message: "Utilisateur introuvable." };
  if (rattachement.proprietaire) return { ok: false, message: "Le compte du propriétaire ne se supprime pas." };
  if (rattachement.userId === session.userId) return { ok: false, message: "On ne supprime pas son propre compte." };

  const exclusif = await compteExclusifA(session.organizationId, rattachement.userId);
  const [compte] = await db
    .select({ nom: users.fullName, email: users.email })
    .from(users)
    .where(eq(users.id, rattachement.userId));

  await db.transaction(async (tx) => {
    const maintenant = new Date();
    await tx
      .update(memberships)
      .set({ status: "suspendu", deletedAt: maintenant, updatedAt: maintenant })
      .where(eq(memberships.id, membershipId));

    // Ses réglages d'accès ne sont pas de l'historique : un accès rouvert
    // repart des modules de son rôle.
    await tx.delete(accesModules).where(eq(accesModules.membershipId, membershipId));

    if (exclusif) {
      await tx
        .update(users)
        .set({ passwordHash: null, ...SANS_DOUBLE, mustChangePassword: true, updatedAt: maintenant })
        .where(eq(users.id, rattachement.userId));
      await tx
        .update(sessions)
        .set({ revokedAt: maintenant })
        .where(and(eq(sessions.userId, rattachement.userId), isNull(sessions.revokedAt)));
    }

    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId: session.organizationId,
      userId: session.userId,
      action: "membre.supprimer",
      entityType: "membership",
      entityId: rattachement.userId,
      before: { nom: compte?.nom, email: compte?.email },
    });
  });

  revalidatePath("/membres", "layout");
  return { ok: true, message: `${compte?.nom ?? "L'utilisateur"} n'a plus accès au logiciel.` };
}

// ---------------------------------------------------------- accès par module

export type ResultatAcces = { ok: true; message: string } | { ok: false; message: string };

const NIVEAUX = ["aucun", "consultation", "complet"] as const;

/**
 * Fixe le niveau d'accès d'un membre à un module.
 *
 * Le niveau RESSERRE ce que le rôle accorde, il n'ajoute rien. Ni le
 * propriétaire ni soi-même ne se règlent ici : le premier n'est jamais
 * restreint, et se fermer un module à soi-même ne laisserait personne pour le
 * rouvrir si l'on était seul à le tenir.
 */
export async function definirAcces(
  membershipId: string,
  moduleKey: string,
  niveau: string,
): Promise<ResultatAcces> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("organisation.membre.gerer");
  if (refus) return { ok: false, message: refus.erreur };

  if (!getModule(moduleKey)) return { ok: false, message: "Module inconnu." };
  if (!NIVEAUX.includes(niveau as (typeof NIVEAUX)[number])) {
    return { ok: false, message: "Niveau inconnu." };
  }

  const rattachement = await rattachementDe(session.organizationId, membershipId);
  if (!rattachement) return { ok: false, message: "Membre introuvable." };
  if (rattachement.proprietaire) {
    return { ok: false, message: "Le propriétaire a toujours accès à tout." };
  }
  if (rattachement.userId === session.userId) {
    return { ok: false, message: "On ne règle pas ses propres accès." };
  }

  await db.transaction(async (tx) => {
    await tx
      .insert(accesModules)
      .values({
        id: newId(),
        organizationId: session.organizationId,
        membershipId,
        moduleKey,
        niveau: niveau as (typeof NIVEAUX)[number],
      })
      .onConflictDoUpdate({
        target: [accesModules.membershipId, accesModules.moduleKey],
        set: { niveau: niveau as (typeof NIVEAUX)[number], updatedAt: new Date() },
      });

    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId: session.organizationId,
      userId: session.userId,
      action: "membre.acces",
      entityType: "membership",
      entityId: rattachement.userId,
      after: { module: moduleKey, niveau },
    });
  });

  revalidatePath("/membres", "layout");
  return { ok: true, message: "Accès mis à jour." };
}

/**
 * Masque ou rend une entrée du menu à UN compte : Caméras, Visiteurs,
 * Perdiem, Mon courrier… L'entrée disparaît de son menu, de son accueil et
 * de sa recherche, et sa page ne s'ouvre plus, même par l'adresse
 * (`exigerEntreprise`). Masquer retire, n'accorde jamais : les droits du
 * rôle s'appliquent toujours.
 *
 * Le tableau se modifie en une instruction (`array_append` /
 * `array_remove`) : deux clics rapprochés ne s'écrasent pas.
 */
export async function basculerEntreeMenu(
  membershipId: string,
  href: string,
  masquer: boolean,
): Promise<ResultatAcces> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("organisation.membre.gerer");
  if (refus) return { ok: false, message: refus.erreur };

  const entree = TOUTES_LES_ENTREES.find((e) => e.href === href);
  if (!entree) return { ok: false, message: "Entrée du menu inconnue." };
  if (!entreeMasquable(entree)) {
    return { ok: false, message: "Les écrans d'administration ne se masquent pas : ils sont déjà réservés à qui administre." };
  }

  const rattachement = await rattachementDe(session.organizationId, membershipId);
  if (!rattachement) return { ok: false, message: "Membre introuvable." };
  if (rattachement.proprietaire) {
    return { ok: false, message: "Le propriétaire voit tout le menu." };
  }
  if (rattachement.userId === session.userId) {
    return { ok: false, message: "On ne règle pas son propre menu." };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(memberships)
      .set({
        // Retirer d'abord : masquer deux fois ne crée pas de doublon.
        entreesMasquees: masquer
          ? sql`array_append(array_remove(${memberships.entreesMasquees}, ${href}::text), ${href}::text)`
          : sql`array_remove(${memberships.entreesMasquees}, ${href}::text)`,
        updatedAt: new Date(),
      })
      .where(and(eq(memberships.id, membershipId), eq(memberships.organizationId, session.organizationId)));

    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId: session.organizationId,
      userId: session.userId,
      action: "membre.menu",
      entityType: "membership",
      entityId: rattachement.userId,
      after: { entree: href, libelle: entree.libelle, masquee: masquer },
    });
  });

  revalidatePath("/membres", "layout");
  return { ok: true, message: masquer ? `« ${entree.libelle} » est masqué.` : `« ${entree.libelle} » est de nouveau visible.` };
}

/**
 * Active ou coupe un module pour toute l'entreprise.
 *
 * Réservé à qui gère les paramètres de l'entreprise : couper un module le
 * retire à tout le monde, propriétaire compris, d'un seul geste.
 */
export async function basculerModule(moduleKey: string, actif: boolean): Promise<ResultatAcces> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("organisation.parametres.gerer");
  if (refus) return { ok: false, message: refus.erreur };

  const definition = getModule(moduleKey);
  if (!definition) return { ok: false, message: "Module inconnu." };

  await db.transaction(async (tx) => {
    await tx
      .insert(organizationModules)
      .values({
        id: newId(),
        organizationId: session.organizationId,
        moduleKey,
        enabled: actif,
      })
      .onConflictDoUpdate({
        target: [organizationModules.organizationId, organizationModules.moduleKey],
        set: { enabled: actif, updatedAt: new Date() },
      });

    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId: session.organizationId,
      userId: session.userId,
      action: actif ? "module.activer" : "module.couper",
      entityType: "module",
      entityId: session.organizationId,
      after: { module: moduleKey },
    });
  });

  revalidatePath("/", "layout");
  return {
    ok: true,
    message: actif ? `${definition.name} activé.` : `${definition.name} coupé pour toute l'entreprise.`,
  };
}

/**
 * Coche et décoche les modules d'un membre en une fois, depuis la fenêtre
 * « Modules de… » de la liste des comptes.
 *
 * Décoché : niveau « aucun », le module disparaît de son menu. Coché : un
 * module fermé redevient « complet » ; un module en consultation le reste —
 * la nuance se règle sur sa page d'accès.
 */
export async function reglerModulesMembre(membershipId: string, proposes: string[], actifs: string[]): Promise<ResultatAcces> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("organisation.membre.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  if (proposes.some((cle) => !getModule(cle))) return { ok: false, message: "Module inconnu." };

  const rattachement = await rattachementDe(session.organizationId, membershipId);
  if (!rattachement) return { ok: false, message: "Membre introuvable." };
  if (rattachement.proprietaire) return { ok: false, message: "Le propriétaire a toujours accès à tout." };
  if (rattachement.userId === session.userId) return { ok: false, message: "On ne règle pas ses propres accès." };

  const ouverts = new Set(actifs);
  const fermes: string[] = [];
  await db.transaction(async (tx) => {
    const actuels = await tx
      .select({ cle: accesModules.moduleKey, niveau: accesModules.niveau })
      .from(accesModules)
      .where(eq(accesModules.membershipId, membershipId));
    const niveau = new Map(actuels.map((a) => [a.cle, a.niveau]));
    for (const cle of proposes) {
      if (!ouverts.has(cle)) {
        fermes.push(cle);
        await tx
          .insert(accesModules)
          .values({ id: newId(), organizationId: session.organizationId, membershipId, moduleKey: cle, niveau: "aucun" })
          .onConflictDoUpdate({
            target: [accesModules.membershipId, accesModules.moduleKey],
            set: { niveau: "aucun", updatedAt: new Date() },
          });
      } else if (niveau.get(cle) === "aucun") {
        await tx.delete(accesModules).where(and(eq(accesModules.membershipId, membershipId), eq(accesModules.moduleKey, cle)));
      }
    }
    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId: session.organizationId,
      userId: session.userId,
      action: "membre.modules",
      entityType: "membership",
      entityId: rattachement.userId,
      after: { fermes },
    });
  });

  revalidatePath("/membres", "layout");
  return {
    ok: true,
    message: fermes.length === 0 ? "Tous ses modules sont ouverts." : `${fermes.length} module${fermes.length > 1 ? "s" : ""} indisponible${fermes.length > 1 ? "s" : ""} pour cette personne.`,
  };
}

/**
 * Enregistre la grille « Modules par rôle » : la liste complète des couples
 * (rôle, module) désactivés remplace la précédente. Réservé au propriétaire,
 * comme le dit l'écran : c'est la porte de tous les comptes d'un rôle.
 */
export async function enregistrerModulesRoles(desactives: { roleId: string; moduleKey: string }[]): Promise<ResultatAcces> {
  const session = await exigerEntreprise();
  if (!session.estProprietaire) return { ok: false, message: "Seul le propriétaire règle les modules par rôle." };
  if (desactives.some((d) => !getModule(d.moduleKey))) return { ok: false, message: "Module inconnu." };

  const lesRoles = await db
    .select({ id: roles.id, cle: roles.key })
    .from(roles)
    .where(and(eq(roles.organizationId, session.organizationId), isNull(roles.deletedAt)));
  const connus = new Map(lesRoles.map((r) => [r.id, r.cle]));
  if (desactives.some((d) => !connus.has(d.roleId))) return { ok: false, message: "Rôle inconnu." };
  if (desactives.some((d) => connus.get(d.roleId) === "proprietaire")) {
    return { ok: false, message: "Le rôle de propriétaire garde tous ses modules." };
  }

  const uniques = [...new Map(desactives.map((d) => [`${d.roleId}:${d.moduleKey}`, d])).values()];
  await db.transaction(async (tx) => {
    await tx.delete(accesModulesRoles).where(eq(accesModulesRoles.organizationId, session.organizationId));
    if (uniques.length) {
      await tx.insert(accesModulesRoles).values(
        uniques.map((d) => ({ id: newId(), organizationId: session.organizationId, roleId: d.roleId, moduleKey: d.moduleKey })),
      );
    }
    await tx.insert(auditLogs).values({
      id: newId(),
      organizationId: session.organizationId,
      userId: session.userId,
      action: "role.modules",
      entityType: "organization",
      entityId: session.organizationId,
      after: { desactives: uniques },
    });
  });

  revalidatePath("/membres", "layout");
  return {
    ok: true,
    message: uniques.length === 0 ? "Chaque rôle a tous ses modules." : `${uniques.length} désactivation${uniques.length > 1 ? "s" : ""} enregistrée${uniques.length > 1 ? "s" : ""}.`,
  };
}
