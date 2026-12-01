import { and, eq, isNull, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { creerArticlePour } from "@/modules/catalogue/creation";
import { annulerMouvementDans, modifierMouvementDans, supprimerMouvementDans } from "@/modules/stock/correction-mouvements";
import { creerDepotDans, enregistrerMouvementDans, transfererDans } from "@/modules/stock/creation";
import { mouvementsStock } from "@/modules/stock/schema";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let yopougon: string;
let adjame: string;
let ciment: string;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ id: yopougon } = await db.transaction((tx) => creerDepotDans(tx, org, { nom: "Yopougon" }, user)));
  ({ id: adjame } = await db.transaction((tx) => creerDepotDans(tx, org, { nom: "Adjamé" }, user)));
  ({ id: ciment } = await creerArticlePour(org, { designation: "Ciment CPJ 45", unite: "piece", prixVente: 5_500, prixAchat: 4_500 }, user));
});
afterAll(async () => fermer());

const stock = async (depot: string) =>
  Number(
    (
      await db
        .select({ q: sql<string>`coalesce(sum(${mouvementsStock.quantite}), 0)` })
        .from(mouvementsStock)
        .where(and(eq(mouvementsStock.articleId, ciment), eq(mouvementsStock.depotId, depot), isNull(mouvementsStock.deletedAt)))
    )[0].q,
  );
const entree = (quantite: number) => db.transaction((tx) => enregistrerMouvementDans(tx, org, { depotId: yopougon, articleId: ciment, type: "reception", quantite, coutUnitaire: 4_500 }, user));
const ligne = async (id: string) => (await db.select().from(mouvementsStock).where(eq(mouvementsStock.id, id)))[0];

describe("mouvements de stock : modifier, annuler, supprimer", () => {
  it("annule par contre-mouvement, modifie par annulation et ressaisie", async () => {
    const avant = await stock(yopougon);
    const { id } = await entree(10_000);
    await db.transaction((tx) => modifierMouvementDans(tx, org, id, { quantite: 8_000 }, user));
    expect(await stock(yopougon)).toBe(avant + 8_000);
    expect((await ligne(id)).annuleLe).not.toBeNull();
    await expect(db.transaction((tx) => annulerMouvementDans(tx, org, id, "Encore", user))).rejects.toThrow(/déjà annulé/);

    const { id: autre } = await entree(5_000);
    await db.transaction((tx) => annulerMouvementDans(tx, org, autre, "Saisie en double", user));
    expect(await stock(yopougon)).toBe(avant + 8_000);
  });

  it("un transfert s'annule des deux côtés ; supprimer retire la ligne et son contre-mouvement", async () => {
    await entree(20_000);
    const y = await stock(yopougon);
    const a = await stock(adjame);
    await db.transaction((tx) => transfererDans(tx, org, { depotSourceId: yopougon, depotDestinationId: adjame, articleId: ciment, quantite: 6_000 }, user));
    const [sortie] = await db.select().from(mouvementsStock).where(and(eq(mouvementsStock.type, "transfert"), eq(mouvementsStock.depotId, yopougon)));
    await db.transaction((tx) => annulerMouvementDans(tx, org, sortie.id, "Mauvais dépôt", user));
    expect(await stock(yopougon)).toBe(y);
    expect(await stock(adjame)).toBe(a);

    const { id } = await entree(3_000);
    await db.transaction((tx) => supprimerMouvementDans(tx, org, id, user));
    expect(await stock(yopougon)).toBe(y);
    const restes = await db.select().from(mouvementsStock).where(and(eq(mouvementsStock.origineId, id), isNull(mouvementsStock.deletedAt)));
    expect(restes).toHaveLength(0);
  });

  it("refuse un mouvement né d'une pièce ou un contre-mouvement", async () => {
    const { id } = await db.transaction((tx) =>
      enregistrerMouvementDans(tx, org, { depotId: yopougon, articleId: ciment, type: "reception", quantite: 1_000, origineType: "reception_achat", origineId: ciment, piece: "BR-2026-00001" }, user),
    );
    await expect(db.transaction((tx) => annulerMouvementDans(tx, org, id, "Erreur", user))).rejects.toThrow(/corrigez la pièce/);
  });
});
