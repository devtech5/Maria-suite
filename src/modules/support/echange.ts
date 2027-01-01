import "server-only";

import { after } from "next/server";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { env } from "@/env";
import { tracerPour } from "@/lib/audit";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { reglages } from "@/lib/reglages";
import { VERSION_APPLICATION, versionPlusRecente } from "@/lib/version";
import { notifier } from "@/modules/communication/notifications";

import { empreinteCle, estReliee, liaison, prevenirAuteur, proprietaires } from "./donnees";
import { LOT_MAX, messageEditeur, NATURES, SUIVIS_MAX, type MessageClient, type MessageEditeur } from "./regles";
import { installationsClientes, liaisonsSupport, retoursSupport } from "./schema";

/**
 * L'échange entre un client et l'éditeur : une seule requête, toujours lancée
 * par le CLIENT. L'éditeur n'a donc aucun accès aux installations clientes, ni
 * adresse ni mot de passe à garder. Rejouable : un retour porte le même
 * identifiant des deux côtés.
 */

// ------------------------------------------------------------ côté éditeur

/** L'installation qui présente cette clé, ou `null`. */
export async function clientDeLaCle(cle: string) {
  const [c] = await db
    .select()
    .from(installationsClientes)
    .where(and(eq(installationsClientes.cleHash, empreinteCle(cle)), eq(installationsClientes.actif, true), isNull(installationsClientes.deletedAt)));
  return c ?? null;
}

export async function recevoirPour(client: typeof installationsClientes.$inferSelect, m: MessageClient, versionIci = VERSION_APPLICATION, maintenant = new Date()): Promise<MessageEditeur> {
  const org = client.organizationId;
  const nouveaux = m.retours.length
    ? await db
        .insert(retoursSupport)
        .values(
          m.retours.map((r) => ({
            id: r.id,
            organizationId: org,
            installationId: client.id,
            numero: r.numero,
            nature: r.nature,
            titre: r.titre,
            description: r.description,
            ecran: r.ecran,
            versionApplication: r.version,
            createdAt: new Date(r.creeLe),
          })),
        )
        .onConflictDoNothing({ target: retoursSupport.id })
        .returning({ id: retoursSupport.id, numero: retoursSupport.numero, nature: retoursSupport.nature, titre: retoursSupport.titre })
    : [];
  // Seuls les retours de CE client sont confirmés : un identifiant déjà pris par un autre ne l'est pas.
  const recus = m.retours.length
    ? await db.select({ id: retoursSupport.id }).from(retoursSupport).where(and(eq(retoursSupport.installationId, client.id), inArray(retoursSupport.id, m.retours.map((r) => r.id))))
    : [];

  await db
    .update(installationsClientes)
    .set({ versionClient: m.version || null, vueLe: maintenant, miseAJourDemandeeLe: m.demandeMiseAJour ? (client.miseAJourDemandeeLe ?? maintenant) : null })
    .where(eq(installationsClientes.id, client.id));

  const a = nouveaux.length > 0 || (m.demandeMiseAJour && !client.miseAJourDemandeeLe) ? await utilisateursAyantDroit(org, "support.clients") : [];
  if (nouveaux.length > 0) {
    const [r] = nouveaux;
    await notifier(org, a, {
      categorie: "support",
      titre: nouveaux.length > 1 ? `${client.nom} : ${nouveaux.length} nouveaux retours` : `${client.nom} · ${NATURES[r.nature]} : ${r.titre}`,
      corps: nouveaux.map((n) => n.numero).join(", ").slice(0, 200),
      lien: "/support/clients",
    });
  }
  if (m.demandeMiseAJour && !client.miseAJourDemandeeLe) {
    await notifier(org, a, { categorie: "support", titre: `${client.nom} demande sa mise à jour`, corps: "Sauvegardez sa base, puis lancez le déploiement de son installation.", lien: "/support/clients" });
  }

  const suivis = await db
    .select({ id: retoursSupport.id, statut: retoursSupport.statut, reponse: retoursSupport.reponse })
    .from(retoursSupport)
    .where(and(eq(retoursSupport.installationId, client.id), isNull(retoursSupport.deletedAt)))
    .orderBy(desc(retoursSupport.updatedAt))
    .limit(SUIVIS_MAX);
  return { version: versionIci, recus: recus.map((r) => r.id), suivis };
}

// ------------------------------------------------------------- côté client

async function envoyer(m: MessageClient): Promise<MessageEditeur> {
  const url = new URL("/api/support/echange", env.SUPPORT_URL);
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") throw new Error("SUPPORT_URL doit être en https.");
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.SUPPORT_CLE}` },
    body: JSON.stringify(m),
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(r.status === 401 ? "Clé refusée par l'éditeur." : `Réponse ${r.status} de l'éditeur.`);
  return messageEditeur.parse(await r.json());
}

/** Envoie ce qui attend, reçoit les réponses et la version de l'éditeur. */
export async function echangerPour(organizationId: string, appel: (m: MessageClient) => Promise<MessageEditeur> = envoyer, versionIci = VERSION_APPLICATION): Promise<boolean> {
  const etat = await liaison(organizationId);
  const attente = await db
    .select()
    .from(retoursSupport)
    .where(and(eq(retoursSupport.organizationId, organizationId), isNull(retoursSupport.installationId), isNull(retoursSupport.transmisLe), isNull(retoursSupport.deletedAt)))
    .orderBy(asc(retoursSupport.createdAt))
    .limit(LOT_MAX);

  let recu: MessageEditeur;
  try {
    recu = await appel({
      version: versionIci,
      demandeMiseAJour: Boolean(etat?.demandeePour) && etat?.demandeePour === versionIci,
      retours: attente.map((r) => ({ id: r.id, numero: r.numero, nature: r.nature, titre: r.titre, description: r.description, ecran: r.ecran, version: r.versionApplication, creeLe: r.createdAt.toISOString() })),
    });
  } catch (erreur) {
    const message = erreur instanceof Error ? erreur.message : String(erreur);
    console.error(JSON.stringify({ evenement: "support_en_echec", message, horodatage: new Date().toISOString() }));
    await poserLiaison(organizationId, { erreur: message.slice(0, 200) });
    return false;
  }

  const maintenant = new Date();
  if (recu.recus.length > 0) {
    await db
      .update(retoursSupport)
      .set({ transmisLe: maintenant })
      .where(and(eq(retoursSupport.organizationId, organizationId), isNull(retoursSupport.transmisLe), inArray(retoursSupport.id, recu.recus)));
  }
  for (const s of recu.suivis) {
    // Écrit seulement ce qui change : l'auteur n'est prévenu qu'une fois par réponse.
    const [r] = await db
      .update(retoursSupport)
      .set({ statut: s.statut, reponse: s.reponse, traiteLe: maintenant, updatedAt: maintenant, version: sql`${retoursSupport.version} + 1` })
      .where(
        and(
          eq(retoursSupport.organizationId, organizationId),
          eq(retoursSupport.id, s.id),
          isNull(retoursSupport.installationId),
          sql`(${retoursSupport.statut}, ${retoursSupport.reponse}) is distinct from (${s.statut}::text, ${s.reponse}::text)`,
        ),
      )
      .returning();
    if (r?.auteurUserId) await prevenirAuteur(organizationId, r.auteurUserId, r.numero, r.titre, s);
  }

  // La nouvelle version s'annonce une fois à qui peut la demander, pas à chaque livraison de l'éditeur.
  const annoncer = reglages().miseAJour === "proposee" && versionPlusRecente(recu.version, versionIci) && etat?.annonceePour !== versionIci;
  await poserLiaison(organizationId, { versionEditeur: recu.version || null, echangeLe: maintenant, erreur: null, ...(annoncer ? { annonceePour: versionIci } : {}) });
  if (annoncer) {
    await notifier(organizationId, await proprietaires(organizationId), {
      categorie: "support",
      titre: "Une nouvelle version de l'application est disponible",
      corps: "Demandez-la depuis Entreprise, onglet Mises à jour.",
      lien: "/entreprise/mises-a-jour",
    });
  }
  return true;
}

async function poserLiaison(organizationId: string, valeurs: Partial<typeof liaisonsSupport.$inferInsert>): Promise<void> {
  await db.insert(liaisonsSupport).values({ organizationId, ...valeurs }).onConflictDoUpdate({ target: liaisonsSupport.organizationId, set: valeurs });
}

/** Demande à l'éditeur d'installer la nouvelle version ici. Tombe d'elle-même une fois la version changée. */
export async function demanderMiseAJourPour(organizationId: string, userId: string, versionIci = VERSION_APPLICATION): Promise<void> {
  const etat = await liaison(organizationId);
  if (!versionPlusRecente(etat?.versionEditeur, versionIci)) throw new Error("Votre application est déjà à jour.");
  await poserLiaison(organizationId, { demandeePour: versionIci });
  await tracerPour(organizationId, userId, { action: "support.mise_a_jour.demander", entite: "organisation", entiteId: organizationId, apres: { de: versionIci, vers: etat?.versionEditeur } });
}

const PAS_MS = 10 * 60_000;
const echanges = new Map<string, number>();

/** Échange APRÈS la réponse, au plus toutes les dix minutes ; `sansAttendre` juste après un envoi. */
export function echangerApresReponse(organizationId: string | null, sansAttendre = false): void {
  if (!organizationId || !estReliee()) return;
  const maintenant = Date.now();
  if (!sansAttendre && maintenant - (echanges.get(organizationId) ?? 0) < PAS_MS) return;
  echanges.set(organizationId, maintenant);
  after(async () => {
    try {
      await echangerPour(organizationId);
    } catch (erreur) {
      console.error("Support : échange impossible", erreur);
    }
  });
}
