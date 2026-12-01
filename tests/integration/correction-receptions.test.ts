import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { annulerReceptionDans, modifierReceptionDans, supprimerReceptionDans } from "@/modules/achats/correction-receptions";
import { creerCommandeDans, enregistrerFacturePour, envoyerCommandeDans, lignesSuivies, recevoirDans } from "@/modules/achats/creation";
import { commandesAchat, receptionsAchat } from "@/modules/achats/schema";
import { creerArticlePour } from "@/modules/catalogue/creation";
import { creerDepotDans } from "@/modules/stock/creation";
import { mouvementsStock } from "@/modules/stock/schema";
import { creerTiersPour } from "@/modules/tiers/creation";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let fournisseur: string;
let depot: string;
let ciment: string;

const aujourdhui = new Date().toISOString().slice(0, 10);

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ id: fournisseur } = await creerTiersPour(org, { nom: "Société Ivoirienne de Ciment", estFournisseur: true }, user));
  ({ id: depot } = await db.transaction((tx) => creerDepotDans(tx, org, { nom: "Magasin central" }, user)));
  ({ id: ciment } = await creerArticlePour(org, { designation: "Ciment CPJ 45", unite: "piece", prixVente: 5_500, prixAchat: 4_500 }, user));
});
afterAll(async () => fermer());

const stock = async () =>
  Number((await db.select({ q: sql<string>`coalesce(sum(${mouvementsStock.quantite}), 0)` }).from(mouvementsStock).where(and(eq(mouvementsStock.articleId, ciment), eq(mouvementsStock.depotId, depot))))[0].q);

async function recue(quantite: number) {
  const { id } = await db.transaction((tx) =>
    creerCommandeDans(tx, org, { fournisseurId: fournisseur, depotId: depot, dateCommande: aujourdhui, lignes: [{ articleId: ciment, designation: "Ciment CPJ 45", quantite: 100_000, prixUnitaireHt: 4_500, tauxTva: 1800, compteAchat: "601" }] }, user),
  );
  await db.transaction((tx) => envoyerCommandeDans(tx, org, id, user));
  const [l] = await lignesSuivies(db, org, id);
  const { numero } = await db.transaction((tx) => recevoirDans(tx, org, id, { date: aujourdhui, depotId: depot, quantites: { [l.id]: quantite } }, user));
  const [r] = await db.select().from(receptionsAchat).where(eq(receptionsAchat.numero, numero));
  return { commande: id, ligne: l.id, reception: r.id };
}
const statut = async (id: string) => (await db.select({ s: commandesAchat.statut }).from(commandesAchat).where(eq(commandesAchat.id, id)))[0].s;

describe("réceptions : modifier, annuler, supprimer", () => {
  it("corrige les quantités : le stock suit, jamais au-delà du commandé ni sous le facturé", async () => {
    const avant = await stock();
    const r = await recue(40_000);
    expect(await stock()).toBe(avant + 40_000);

    await db.transaction((tx) => modifierReceptionDans(tx, org, r.reception, { date: aujourdhui, quantites: { [r.ligne]: 30_000 } }, user));
    expect(await stock()).toBe(avant + 30_000);
    expect(await statut(r.commande)).toBe("partielle");

    await expect(db.transaction((tx) => modifierReceptionDans(tx, org, r.reception, { date: aujourdhui, quantites: { [r.ligne]: 120_000 } }, user))).rejects.toThrow(/plus reçu que commandé/);
    await db.transaction((tx) => modifierReceptionDans(tx, org, r.reception, { date: aujourdhui, quantites: { [r.ligne]: 100_000 } }, user));
    expect(await statut(r.commande)).toBe("recue");

    await enregistrerFacturePour(
      org,
      { fournisseurId: fournisseur, commandeId: r.commande, referenceFournisseur: "SIC-R1", dateFacture: aujourdhui, echeance: aujourdhui, lignes: [{ ligneCommandeId: r.ligne, designation: "Ciment", quantite: 50_000, prixUnitaireHt: 4_500, tauxTva: 1800, compteAchat: "601" }] },
      null,
      user,
    );
    await expect(db.transaction((tx) => modifierReceptionDans(tx, org, r.reception, { date: aujourdhui, quantites: { [r.ligne]: 40_000 } }, user))).rejects.toThrow(/facturé/);
  });

  it("annule : la marchandise ressort, la commande attend de nouveau ; supprime ensuite", async () => {
    const avant = await stock();
    const r = await recue(20_000);
    await db.transaction((tx) => annulerReceptionDans(tx, org, r.reception, "Saisie en double", user));
    expect(await stock()).toBe(avant);
    expect(await statut(r.commande)).toBe("envoyee");
    const [l] = await lignesSuivies(db, org, r.commande);
    expect(l.recue).toBe(0);
    await expect(db.transaction((tx) => modifierReceptionDans(tx, org, r.reception, { date: aujourdhui, quantites: { [r.ligne]: 1_000 } }, user))).rejects.toThrow(/annulée/);

    await db.transaction((tx) => supprimerReceptionDans(tx, org, r.reception, user));
    expect(await stock()).toBe(avant);
    expect((await db.select().from(receptionsAchat).where(eq(receptionsAchat.id, r.reception)))[0].deletedAt).not.toBeNull();
  });
});
