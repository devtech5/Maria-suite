import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { annulerCommandeDans, creerCommandeDans, envoyerCommandeDans, lignesSuivies, modifierCommandeDans, recevoirDans, supprimerCommandeDans } from "@/modules/achats/creation";
import { commandesAchat } from "@/modules/achats/schema";
import { creerDepotDans } from "@/modules/stock/creation";
import { creerTiersPour } from "@/modules/tiers/creation";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let fournisseur: string;
let depot: string;

const aujourdhui = new Date().toISOString().slice(0, 10);
const transport = { designation: "Transport du ciment", quantite: 10_000, prixUnitaireHt: 5_000, tauxTva: 1800, compteAchat: "624" };

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ id: fournisseur } = await creerTiersPour(org, { nom: "Transports Kouassi", estFournisseur: true }, user));
  ({ id: depot } = await db.transaction((tx) => creerDepotDans(tx, org, { nom: "Magasin central" }, user)));
});
afterAll(async () => fermer());

const commande = (o: Partial<typeof transport> = {}) => ({ fournisseurId: fournisseur, dateCommande: aujourdhui, lignes: [{ ...transport, ...o }] });
const ligne = async (id: string) => (await db.select().from(commandesAchat).where(eq(commandesAchat.id, id)))[0];
async function envoyee() {
  const { id } = await db.transaction((tx) => creerCommandeDans(tx, org, commande(), user));
  await db.transaction((tx) => envoyerCommandeDans(tx, org, id, user));
  return id;
}

describe("bons de commande fournisseurs : modifier, annuler, supprimer", () => {
  it("une commande envoyée ne se modifie que par qui administre, tant que rien n'est reçu", async () => {
    const id = await envoyee();
    await expect(db.transaction((tx) => modifierCommandeDans(tx, org, id, commande({ quantite: 8_000 }), user))).rejects.toThrow(/administre/);
    await db.transaction((tx) => modifierCommandeDans(tx, org, id, commande({ quantite: 8_000 }), user, true));
    expect(await ligne(id)).toMatchObject({ statut: "envoyee", totalHt: 40_000 });

    const [l] = await lignesSuivies(db, org, id);
    await db.transaction((tx) => recevoirDans(tx, org, id, { date: aujourdhui, depotId: depot, quantites: { [l.id]: 3_000 } }, user));
    await expect(db.transaction((tx) => modifierCommandeDans(tx, org, id, commande(), user, true))).rejects.toThrow(/ne se modifie plus/);
  });

  it("reçue en partie : seul qui administre en abandonne le reliquat ; elle ne se supprime plus", async () => {
    const id = await envoyee();
    const [l] = await lignesSuivies(db, org, id);
    await db.transaction((tx) => recevoirDans(tx, org, id, { date: aujourdhui, depotId: depot, quantites: { [l.id]: 4_000 } }, user));
    expect((await ligne(id)).statut).toBe("partielle");
    await expect(db.transaction((tx) => annulerCommandeDans(tx, org, id, "Fournisseur en rupture", user))).rejects.toThrow(/reliquat/);
    await expect(db.transaction((tx) => supprimerCommandeDans(tx, org, id, user, true))).rejects.toThrow(/Annulez-la/);
    await db.transaction((tx) => annulerCommandeDans(tx, org, id, "Fournisseur en rupture", user, true));
    expect(await ligne(id)).toMatchObject({ statut: "annulee", motifAnnulation: "Fournisseur en rupture" });
  });

  it("supprime : son brouillon par qui passe les commandes, une commande envoyée par qui administre", async () => {
    const { id: brouillon } = await db.transaction((tx) => creerCommandeDans(tx, org, commande(), user));
    await db.transaction((tx) => supprimerCommandeDans(tx, org, brouillon, user));
    expect((await ligne(brouillon)).deletedAt).not.toBeNull();

    const id = await envoyee();
    await expect(db.transaction((tx) => supprimerCommandeDans(tx, org, id, user))).rejects.toThrow(/administre/);
    await db.transaction((tx) => supprimerCommandeDans(tx, org, id, user, true));
    expect((await ligne(id)).deletedAt).not.toBeNull();
  });
});
