import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { memberships, notifications, organizations, roles, users } from "@/db/schema";
import { utilisateursAyantDroit } from "@/lib/droits/destinataires";
import { newId } from "@/lib/ids";
import { reglages } from "@/lib/reglages";
import { chargerReglages } from "@/lib/reglages-serveur";
import { ajouterClientPour, basculerClientPour, clientsRelies, creerRetourPour, liaison, mesRetours, repondrePour, retoursClients, retoursInternes } from "@/modules/support/donnees";
import { clientDeLaCle, demanderMiseAJourPour, echangerPour, recevoirPour } from "@/modules/support/echange";
import { messageClient, messageEditeur, type MessageClient } from "@/modules/support/regles";
import { retoursSupport } from "@/modules/support/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

const [ANCIENNE, RECENTE] = ["20261230100000", "20261231100000"];

let db: typeof Db;
let fermer: () => Promise<void>;
let editeur: string;
let chef: string;
let client: string;
let auteur: string;
let cle: string;

const saisie = { nature: "probleme", titre: "Total absent", description: "Le total du devis ne s'affiche pas.", ecran: "Devis et factures" };
const cloche = async (u: string) => (await db.select({ t: notifications.titre }).from(notifications).where(and(eq(notifications.userId, u), eq(notifications.categorie, "support")))).map((n) => n.t);

async function proprietaire(org: string, userId: string) {
  const [role] = await db.insert(roles).values({ id: newId(), organizationId: org, key: "proprietaire", name: "Propriétaire", isSystem: true }).returning();
  await db.insert(memberships).values({ id: newId(), organizationId: org, userId, roleId: role.id, status: "actif", isOwner: true });
}

/**
 * Les deux installations partagent ici une base : l'identifiant d'un retour y
 * serait déjà pris. Le trajet le décale, à l'aller comme au retour.
 */
const vers = (id: string) => `${id.slice(0, -1)}${(parseInt(id.slice(-1), 16) ^ 1).toString(16)}`;
const envoyes: MessageClient[] = [];
const appel = async (m: MessageClient) => {
  envoyes.push(m);
  const lu = messageClient.parse(JSON.parse(JSON.stringify(m)));
  const c = await clientDeLaCle(cle);
  if (!c) throw new Error("Clé refusée par l'éditeur.");
  const r = messageEditeur.parse(JSON.parse(JSON.stringify(await recevoirPour(c, { ...lu, retours: lu.retours.map((x) => ({ ...x, id: vers(x.id) })) }, RECENTE))));
  return { ...r, recus: r.recus.map(vers), suivis: r.suivis.map((s) => ({ ...s, id: vers(s.id) })) };
};

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: editeur, userId: chef } = await semerEntreprise(db, "Éditeur"));
  ({ organizationId: client, userId: auteur } = await semerEntreprise(db, "Client"));
  await proprietaire(editeur, chef);
  await proprietaire(client, auteur);
  ({ cle } = await ajouterClientPour(editeur, chef, "Exemple Travaux"));
});
afterAll(async () => fermer());

describe("support entre un client et l'éditeur", () => {
  it("refuse une saisie vide ou une nature inconnue", async () => {
    await expect(creerRetourPour(client, auteur, { ...saisie, titre: " " })).rejects.toThrow(/quelques mots/);
    await expect(creerRetourPour(client, auteur, { ...saisie, nature: "autre" })).rejects.toThrow(/Choisissez/);
  });

  it("le retour arrive chez l'éditeur une seule fois, sans le nom de l'auteur", async () => {
    const { numero } = await creerRetourPour(client, auteur, saisie);
    expect(numero).toMatch(/^SUP-\d{4}-00001$/);
    expect((await mesRetours(client, auteur))[0].transmisLe).toBeNull();
    expect(await echangerPour(client, appel, ANCIENNE)).toBe(true);
    expect(JSON.stringify(envoyes[0])).not.toMatch(/Exploitant|exemple\.test/);
    expect((await mesRetours(client, auteur))[0].transmisLe).not.toBeNull();

    // L'accusé de réception se perd : le client renvoie, sans doublon.
    await db.update(retoursSupport).set({ transmisLe: null }).where(eq(retoursSupport.organizationId, client));
    await echangerPour(client, appel, ANCIENNE);
    const recus = await retoursClients(editeur);
    expect(recus).toHaveLength(1);
    expect(recus[0]).toMatchObject({ titre: "Total absent", de: "Exemple Travaux", statut: "nouveau" });
    expect(await retoursInternes(editeur)).toHaveLength(0);
    expect((await cloche(chef)).filter((t) => t.includes("Total absent"))).toHaveLength(1);
  });

  it("la réponse revient à l'auteur, prévenu une seule fois ; il faut le droit sur les clients", async () => {
    const [r] = await retoursClients(editeur);
    await expect(repondrePour(editeur, { userId: chef, interne: true, clients: false }, r.id, "prevu", "")).rejects.toThrow(/introuvable/);
    await expect(repondrePour(editeur, { userId: chef, interne: true, clients: true }, r.id, "refuse", "")).rejects.toThrow(/pourquoi/);
    await repondrePour(editeur, { userId: chef, interne: true, clients: true }, r.id, "prevu", "Corrigé dans la prochaine version.");
    await echangerPour(client, appel, ANCIENNE);
    await echangerPour(client, appel, ANCIENNE);
    expect((await mesRetours(client, auteur))[0]).toMatchObject({ statut: "prevu", reponse: "Corrigé dans la prochaine version." });
    expect((await cloche(auteur)).filter((t) => t.includes("prévu"))).toHaveLength(1);
  });

  it("l'avis d'un collaborateur atteint l'administrateur, qui lit aussi les clients ; le gérant ne lit que les siens", async () => {
    const compte = async (nom: string, cleRole: string) => {
      const [u] = await db.insert(users).values({ id: newId(), fullName: nom, email: `${cleRole}@exemple.test` }).returning();
      const [role] = await db.insert(roles).values({ id: newId(), organizationId: editeur, key: cleRole, name: nom, isSystem: true }).returning();
      await db.insert(memberships).values({ id: newId(), organizationId: editeur, userId: u.id, roleId: role.id, status: "actif", isOwner: false });
      return u.id;
    };
    const admin = await compte("Administrateur", "responsable_informatique");
    const gerant = await compte("Gérant", "gerant");
    const employe = await compte("Employé", "collaborateur");

    await creerRetourPour(editeur, employe, { ...saisie, nature: "avis", titre: "Menu trop long" });
    for (const u of [chef, admin, gerant]) expect((await cloche(u)).filter((t) => t.includes("Avis : Menu trop long"))).toHaveLength(1);
    expect(await utilisateursAyantDroit(editeur, "support.utiliser")).toContain(employe);
    expect((await utilisateursAyantDroit(editeur, "support.clients")).sort()).toEqual([chef, admin].sort());

    const [interne] = await retoursInternes(editeur);
    await expect(repondrePour(editeur, { userId: admin, interne: false, clients: true }, interne.id, "prevu", "")).rejects.toThrow(/introuvable/);
    await repondrePour(editeur, { userId: admin, interne: true, clients: true }, interne.id, "prevu", "Le menu sera raccourci.");
    expect((await mesRetours(editeur, employe))[0]).toMatchObject({ statut: "prevu", reponse: "Le menu sera raccourci." });
    expect((await cloche(employe)).filter((t) => t.includes("prévu"))).toHaveLength(1);
  });

  it("la demande de mise à jour arrive une fois, et tombe quand la version change", async () => {
    await demanderMiseAJourPour(client, auteur, ANCIENNE);
    await echangerPour(client, appel, ANCIENNE);
    await echangerPour(client, appel, ANCIENNE);
    expect((await clientsRelies(editeur))[0].miseAJourDemandeeLe).not.toBeNull();
    expect((await cloche(chef)).filter((t) => t.includes("mise à jour"))).toHaveLength(1);

    await echangerPour(client, appel, RECENTE);
    expect((await clientsRelies(editeur))[0]).toMatchObject({ version: RECENTE, miseAJourDemandeeLe: null });
    await expect(demanderMiseAJourPour(client, auteur, RECENTE)).rejects.toThrow(/déjà à jour/);
  });

  it("une liaison coupée garde le retour en attente et dit pourquoi", async () => {
    const [c] = await clientsRelies(editeur);
    await basculerClientPour(editeur, chef, c.id, false);
    await creerRetourPour(client, auteur, { ...saisie, titre: "Deuxième" });
    expect(await echangerPour(client, appel, RECENTE)).toBe(false);
    expect((await liaison(client))?.erreur).toMatch(/refusée/);
    expect((await mesRetours(client, auteur)).find((r) => r.titre === "Deuxième")?.transmisLe).toBeNull();
    await basculerClientPour(editeur, chef, c.id, true);
    expect(await echangerPour(client, appel, RECENTE)).toBe(true);
    expect(await liaison(client)).toMatchObject({ erreur: null });
    expect(await retoursClients(editeur)).toHaveLength(2);
  });

  it("MARIA GROUP part en automatique sans message, un autre client avec le bouton", async () => {
    await chargerReglages();
    expect(reglages().miseAJour).toBe("proposee");
    await db.update(organizations).set({ slug: "maria-group", createdAt: new Date(0) }).where(eq(organizations.id, editeur));
    await chargerReglages();
    expect(reglages().miseAJour).toBe("silencieuse");
    await db.update(organizations).set({ modeMiseAJour: "automatique" }).where(eq(organizations.id, editeur));
    await chargerReglages();
    expect(reglages().miseAJour).toBe("automatique");
  });
});
