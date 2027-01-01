import "server-only";

import { createHash, randomBytes } from "node:crypto";

import { and, asc, desc, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { env } from "@/env";
import { tracerPour } from "@/lib/audit";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { newId } from "@/lib/ids";
import { reglages } from "@/lib/reglages";
import { prochainNumero } from "@/lib/sequences";
import { VERSION_APPLICATION } from "@/lib/version";
import { notifier } from "@/modules/communication/notifications";

import { formatNumero, lireReponse, lireSaisie, NATURES, STATUTS, type Nature, type Statut } from "./regles";
import { installationsClientes, liaisonsSupport, retoursSupport } from "./schema";

/** Cette installation envoie ses retours à l'éditeur. */
export const estReliee = (): boolean => Boolean(env.SUPPORT_URL && env.SUPPORT_CLE);

/** Cette installation est celle de l'éditeur : elle reçoit les retours des clients. */
export const estEditeur = (): boolean => !estReliee() && reglages().marque === "maria";

export async function proprietaires(organizationId: string): Promise<string[]> {
  const lignes = await db
    .select({ id: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.organizationId, organizationId), eq(memberships.isOwner, true), eq(memberships.status, "actif")));
  return lignes.map((l) => l.id);
}

export async function creerRetourPour(organizationId: string, userId: string, brut: Record<string, unknown>, maintenant = new Date()): Promise<{ id: string; numero: string }> {
  const s = lireSaisie(brut);
  const id = newId();
  const numero = await db.transaction(async (tx) => {
    const num = await prochainNumero(tx, organizationId, formatNumero(maintenant.getUTCFullYear()));
    await tx.insert(retoursSupport).values({
      id,
      organizationId,
      numero: num,
      auteurUserId: userId,
      nature: s.nature,
      titre: s.titre,
      description: s.description,
      ecran: s.ecran || null,
      versionApplication: VERSION_APPLICATION || null,
    });
    return num;
  });
  await tracerPour(organizationId, userId, { action: "support.envoyer", entite: "retour_support", entiteId: id, apres: { numero, nature: s.nature, titre: s.titre } });
  // Reliée, la réponse vient de l'éditeur : il n'y a personne à prévenir ici.
  if (!estReliee()) {
    await notifier(organizationId, (await utilisateursAyantDroit(organizationId, "support.traiter")).filter((u) => u !== userId), {
      categorie: "support",
      titre: `${numero} · ${NATURES[s.nature]} : ${s.titre}`,
      corps: s.description.slice(0, 200),
      lien: "/support/tous",
    });
  }
  return { id, numero };
}

export interface RetourVue {
  id: string;
  numero: string;
  nature: Nature;
  titre: string;
  description: string;
  ecran: string | null;
  version: string | null;
  statut: Statut;
  reponse: string | null;
  traiteLe: Date | null;
  creeLe: Date;
  transmisLe: Date | null;
  /** Auteur d'ici, ou nom du client. */
  de: string;
}

async function lire(organizationId: string, condition: SQL | undefined): Promise<RetourVue[]> {
  const lignes = await db
    .select({ r: retoursSupport, auteur: users.fullName, client: installationsClientes.nom })
    .from(retoursSupport)
    .leftJoin(users, eq(users.id, retoursSupport.auteurUserId))
    .leftJoin(installationsClientes, eq(installationsClientes.id, retoursSupport.installationId))
    .where(and(eq(retoursSupport.organizationId, organizationId), isNull(retoursSupport.deletedAt), condition))
    // Ce qui attend d'abord, puis le plus récent.
    .orderBy(sql`${retoursSupport.statut} in ('regle', 'refuse')`, desc(retoursSupport.createdAt))
    .limit(300);
  return lignes.map(({ r, auteur, client }) => ({
    id: r.id,
    numero: r.numero,
    nature: r.nature,
    titre: r.titre,
    description: r.description,
    ecran: r.ecran,
    version: r.versionApplication,
    statut: r.statut,
    reponse: r.reponse,
    traiteLe: r.traiteLe,
    creeLe: r.createdAt,
    transmisLe: r.transmisLe,
    de: client ?? auteur ?? "Compte supprimé",
  }));
}

export const mesRetours = (organizationId: string, userId: string) => lire(organizationId, eq(retoursSupport.auteurUserId, userId));
/** Les retours écrits dans cette entreprise. */
export const retoursInternes = (organizationId: string) => lire(organizationId, isNull(retoursSupport.installationId));
/** Ceux des entreprises clientes : `support.clients`, chez l'éditeur. */
export const retoursClients = (organizationId: string) => lire(organizationId, isNotNull(retoursSupport.installationId));

/**
 * Répond à un retour. Celui d'un client demande `support.clients`, celui d'un
 * collaborateur d'ici `support.traiter` ; la réponse à un client part au prochain échange avec le client.
 */
export async function repondrePour(organizationId: string, acteur: { userId: string; interne: boolean; clients: boolean }, id: string, statut: unknown, reponse: unknown, maintenant = new Date()): Promise<Statut> {
  if (estReliee()) throw new Error("Les réponses viennent de l'éditeur de l'application.");
  const lu = lireReponse(statut, reponse);
  const [r] = await db.select().from(retoursSupport).where(and(eq(retoursSupport.organizationId, organizationId), eq(retoursSupport.id, id), isNull(retoursSupport.deletedAt)));
  if (!r || !(r.installationId ? acteur.clients : acteur.interne)) throw new Error("Retour introuvable.");
  await db
    .update(retoursSupport)
    .set({ ...lu, traiteParUserId: acteur.userId, traiteLe: maintenant, updatedAt: maintenant, version: sql`${retoursSupport.version} + 1` })
    .where(eq(retoursSupport.id, r.id));
  await tracerPour(organizationId, acteur.userId, { action: "support.repondre", entite: "retour_support", entiteId: r.id, avant: { statut: r.statut, reponse: r.reponse }, apres: lu });
  if (r.auteurUserId && r.auteurUserId !== acteur.userId) await prevenirAuteur(organizationId, r.auteurUserId, r.numero, r.titre, lu);
  return lu.statut;
}

export async function prevenirAuteur(organizationId: string, auteur: string, numero: string, titre: string, r: { statut: Statut; reponse: string | null }): Promise<void> {
  await notifier(organizationId, [auteur], { categorie: "support", titre: `${numero} : ${STATUTS[r.statut].toLowerCase()}`, corps: r.reponse ?? titre, lien: "/support" });
}

export const empreinteCle = (cle: string): string => createHash("sha256").update(cle).digest("hex");

export interface ClientVue {
  id: string;
  nom: string;
  actif: boolean;
  version: string | null;
  vueLe: Date | null;
  miseAJourDemandeeLe: Date | null;
}

export async function clientsRelies(organizationId: string): Promise<ClientVue[]> {
  return db
    .select({
      id: installationsClientes.id,
      nom: installationsClientes.nom,
      actif: installationsClientes.actif,
      version: installationsClientes.versionClient,
      vueLe: installationsClientes.vueLe,
      miseAJourDemandeeLe: installationsClientes.miseAJourDemandeeLe,
    })
    .from(installationsClientes)
    .where(and(eq(installationsClientes.organizationId, organizationId), isNull(installationsClientes.deletedAt)))
    .orderBy(asc(installationsClientes.nom));
}

/** Relie un client. La clé n'est rendue qu'ici : la base n'en garde que l'empreinte. */
export async function ajouterClientPour(organizationId: string, userId: string, brut: string): Promise<{ id: string; cle: string }> {
  const nom = brut.trim();
  if (nom.length < 2 || nom.length > 80) throw new Error("Donnez le nom du client (80 caractères au plus).");
  const id = newId();
  const cle = randomBytes(32).toString("base64url");
  await db.insert(installationsClientes).values({ id, organizationId, nom, cleHash: empreinteCle(cle) });
  await tracerPour(organizationId, userId, { action: "support.client.ajouter", entite: "installation_cliente", entiteId: id, apres: { nom } });
  return { id, cle };
}

/** Coupe ou rétablit la liaison d'un client ; ses retours déjà reçus restent. */
export async function basculerClientPour(organizationId: string, userId: string, id: string, actif: boolean): Promise<void> {
  const [c] = await db
    .update(installationsClientes)
    .set({ actif, updatedAt: new Date(), version: sql`${installationsClientes.version} + 1` })
    .where(and(eq(installationsClientes.organizationId, organizationId), eq(installationsClientes.id, id), isNull(installationsClientes.deletedAt)))
    .returning({ nom: installationsClientes.nom });
  if (!c) throw new Error("Client introuvable.");
  await tracerPour(organizationId, userId, { action: "support.client.basculer", entite: "installation_cliente", entiteId: id, apres: { nom: c.nom, actif } });
}

export async function liaison(organizationId: string) {
  const [l] = await db.select().from(liaisonsSupport).where(eq(liaisonsSupport.organizationId, organizationId));
  return l ?? null;
}
