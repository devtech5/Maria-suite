import { and, eq, inArray, isNull, like, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { enregistrerAvoirFournisseurDans, annulerAvoirFournisseurDans } from "@/modules/achats/avoirs";
import { annulerFactureFournisseurDans, modifierFactureDans } from "@/modules/achats/correction-factures";
import { enregistrerFacturePour, reglerDans } from "@/modules/achats/creation";
import { listerFactures } from "@/modules/achats/requetes";
import { facturesFournisseur } from "@/modules/achats/schema";
import { creerArticlePour } from "@/modules/catalogue/creation";
import { ecritures, lignesEcriture } from "@/modules/comptabilite/schema";
import { creerAvoirPartielDans } from "@/modules/facturation/avoirs-partiels";
import { annulerAvoirDans, annulerFactureClientDans } from "@/modules/facturation/correction-factures";
import { emettreDans, encaisserDans, enregistrerBrouillonDans } from "@/modules/facturation/creation";
import { detailsPieces, listerPieces } from "@/modules/facturation/requetes";
import { piecesCommerciales } from "@/modules/facturation/schema";
import { creerDepotDans, enregistrerMouvementDans as mouvementStock } from "@/modules/stock/creation";
import { mouvementsStock } from "@/modules/stock/schema";
import { creerTiersPour } from "@/modules/tiers/creation";
import { creerCompteDans, soldeDuCompte } from "@/modules/tresorerie/creation";
import { enregistrerMouvementDans } from "@/modules/tresorerie/creation-mouvements";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let client: string;
let fournisseur: string;
let caisse: string;
let ciment: string;
const jour = new Date().toISOString().slice(0, 10);
const admin = () => ({ userId: user, annule: true, saisit: true, administre: true });

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ id: client } = await creerTiersPour(org, { nom: "Client fictif", nature: "entreprise" }, user));
  ({ id: fournisseur } = await creerTiersPour(org, { nom: "Cimenterie fictive", estFournisseur: true }, user));
  ({ id: caisse } = await db.transaction((tx) => creerCompteDans(tx, org, { nom: "Caisse", nature: "caisse", compte: "571", seuilAlerte: 0 }, user)));
  await db.transaction((tx) => enregistrerMouvementDans(tx, org, { compteId: caisse, nature: "apport", montant: 5_000_000, date: jour }, user));
  const { id: depot } = await db.transaction((tx) => creerDepotDans(tx, org, { nom: "Magasin" }, user));
  ({ id: ciment } = await creerArticlePour(org, { designation: "Ciment", prixVente: 5_900 }, user));
  await db.transaction((tx) => mouvementStock(tx, org, { depotId: depot, articleId: ciment, type: "reception", quantite: 100_000, coutUnitaire: 4_000 }, user));
});
afterAll(async () => fermer());

async function facture() {
  const { id } = await db.transaction((tx) =>
    enregistrerBrouillonDans(
      tx,
      org,
      {
        nature: "facture",
        clientId: client,
        datePiece: jour,
        lignes: [
          { articleId: ciment, designation: "Ciment", quantite: 10_000, prixUnitaireHt: 5_000, remise: 1_000 },
          { articleId: null, designation: "Livraison", quantite: 1_000, prixUnitaireHt: 20_000 },
        ],
      },
      user,
    ),
  );
  await db.transaction((tx) => emettreDans(tx, org, id, user));
  const lignes = (await detailsPieces(org)).lignes.get(id)!;
  return { id, ciment: lignes[0].id, livraison: lignes[1].id };
}
const vue = async (id: string) => (await listerPieces(org)).find((p) => p.id === id)!;
const avoir = (id: string, lignes: { ligneId: string; quantite: number }[]) => db.transaction((tx) => creerAvoirPartielDans(tx, org, id, { motif: "Sacs rendus", lignes }, admin()));
const encaisser = (pieceId: string, montant: number) => db.transaction((tx) => encaisserDans(tx, org, { pieceId, montant, moyen: "especes", date: jour }, user));
const stock = async () => Number((await db.select({ q: sql<string>`sum(${mouvementsStock.quantite})` }).from(mouvementsStock).where(eq(mouvementsStock.articleId, ciment)))[0].q);
async function ouvert(pieces: string[], compte: string) {
  return (
    await db
      .select({ id: lignesEcriture.id })
      .from(lignesEcriture)
      .innerJoin(ecritures, eq(ecritures.id, lignesEcriture.ecritureId))
      .where(and(inArray(ecritures.pieceId, pieces), like(lignesEcriture.compte, `${compte}%`), isNull(lignesEcriture.lettrage)))
  ).length;
}

describe("avoir partiel d'une facture client", () => {
  it("réduit le reste dû et le 411, rentre la marchandise ; soldée, tout se lettre", async () => {
    const f = await facture();
    // 49 000 + 20 000 HT, 18 % : 81 420.
    expect(await vue(f.id)).toMatchObject({ totalTtc: 81_420, netAPayer: 81_420 });
    const avant = { stock: await stock(), du: await soldeDuCompte(db, org, "411") };

    const a = await avoir(f.id, [{ ligneId: f.ciment, quantite: 2_000 }]);
    // Deux sacs : 10 000 moins un cinquième de la remise, 9 800 HT, 11 564 TTC.
    expect(a).toMatchObject({ montant: 11_564, reste: 69_856 });
    expect(await vue(f.id)).toMatchObject({ statut: "emise", avoirsPartiels: 11_564, netAPayer: 69_856 });
    expect(await stock()).toBe(avant.stock + 2_000);
    expect(await soldeDuCompte(db, org, "411")).toBe(avant.du - 11_564);
    expect((await detailsPieces(org)).lignes.get(f.id)![0].repris).toBe(2_000);

    await expect(avoir(f.id, [{ ligneId: f.ciment, quantite: 8_001 }])).rejects.toThrow(/pas plus/);
    await expect(db.transaction((tx) => annulerFactureClientDans(tx, org, f.id, "Erreur", admin()))).rejects.toThrow(/avoirs partiels/);
    await expect(encaisser(f.id, 69_857)).rejects.toThrow(/dépasse/);
    await encaisser(f.id, 69_856);
    expect(await ouvert([f.id, a.id], "411")).toBe(0);
  });

  it("ne rend pas l'argent déjà reçu, et solde la facture quand il couvre le reste", async () => {
    const f = await facture();
    await encaisser(f.id, 57_820);
    await expect(avoir(f.id, [{ ligneId: f.livraison, quantite: 1_000 }, { ligneId: f.ciment, quantite: 1_000 }])).rejects.toThrow(/déjà payé/);
    const a = await avoir(f.id, [{ ligneId: f.livraison, quantite: 1_000 }]);
    expect(a.reste).toBe(0);
    expect(await ouvert([f.id, a.id], "411")).toBe(0);
  });

  it("annulé, rend son montant à la facture, l'autre avoir restant en vigueur", async () => {
    const f = await facture();
    const a1 = await avoir(f.id, [{ ligneId: f.ciment, quantite: 5_000 }]);
    const a2 = await avoir(f.id, [{ ligneId: f.ciment, quantite: 5_000 }, { ligneId: f.livraison, quantite: 1_000 }]);
    expect(a2.reste).toBe(0);
    const avant = await stock();
    await db.transaction((tx) => annulerAvoirDans(tx, org, a1.id, "Erreur", admin()));
    expect(await stock()).toBe(avant - 5_000);
    expect(await vue(f.id)).toMatchObject({ statut: "emise", avoirsPartiels: a2.montant, netAPayer: a1.montant });
    expect(await ouvert([a1.id], "411")).toBe(0);
    await encaisser(f.id, a1.montant);
    expect(await ouvert([f.id, a1.id, a2.id], "411")).toBe(0);
  });

  it("sans droit, sans motif, sur un brouillon ou une facture annulée : refusé", async () => {
    const f = await facture();
    const demande = { motif: "Sacs rendus", lignes: [{ ligneId: f.ciment, quantite: 1_000 }] };
    await expect(db.transaction((tx) => creerAvoirPartielDans(tx, org, f.id, demande, { userId: user, annule: false, administre: false }))).rejects.toThrow(/Droit/);
    await expect(db.transaction((tx) => creerAvoirPartielDans(tx, org, f.id, { ...demande, motif: " " }, admin()))).rejects.toThrow(/motif/);
    await db.transaction((tx) => annulerFactureClientDans(tx, org, f.id, "Erreur", admin()));
    await expect(avoir(f.id, demande.lignes)).rejects.toThrow(/émise/);
    const [{ n }] = await db.select({ n: sql<string>`count(*)` }).from(piecesCommerciales).where(and(eq(piecesCommerciales.nature, "avoir"), eq(piecesCommerciales.statut, "brouillon")));
    expect(Number(n)).toBe(0);
  });
});

describe("avoir d'un fournisseur", () => {
  let rang = 0;
  async function achat() {
    const referenceFournisseur = `CIM-${++rang}`;
    const lignes = [{ designation: "Ciment", quantite: 10_000, prixUnitaireHt: 5_000, tauxTva: 1800, compteAchat: "601" }];
    await enregistrerFacturePour(org, { fournisseurId: fournisseur, referenceFournisseur, dateFacture: jour, echeance: jour, lignes }, null, user);
    return { ...(await db.select().from(facturesFournisseur).where(eq(facturesFournisseur.referenceFournisseur, referenceFournisseur)))[0], lignes };
  }
  const saisir = (id: string, montantHt: number, referenceFournisseur: string) =>
    db.transaction((tx) => enregistrerAvoirFournisseurDans(tx, org, id, { referenceFournisseur, dateAvoir: jour, motif: "Sacs percés", lignes: [{ ordre: 0, montantHt }] }, admin()));
  const regler = (id: string, montant: number) => db.transaction((tx) => reglerDans(tx, org, id, { montant, compteTresorerieId: caisse, date: jour }, user));
  const lue = async (id: string) => (await listerFactures(org)).find((f) => f.id === id)!;

  it("réduit la dette, l'achat et la TVA récupérable ; le même papier ne passe pas deux fois", async () => {
    const f = await achat();
    const avant = { c401: await soldeDuCompte(db, org, "401"), c601: await soldeDuCompte(db, org, "601"), c4451: await soldeDuCompte(db, org, "4451") };
    const a = await saisir(f.id, 10_000, "AV-1");
    expect(a).toMatchObject({ montant: 11_800, reste: 47_200 });
    expect(Math.abs((await soldeDuCompte(db, org, "401")) - avant.c401)).toBe(11_800);
    expect((await soldeDuCompte(db, org, "601")) - avant.c601).toBe(-10_000);
    expect((await soldeDuCompte(db, org, "4451")) - avant.c4451).toBe(-1_800);
    expect(await lue(f.id)).toMatchObject({ reste: 47_200, totalAvoirs: 11_800, lignes: [{ repris: 10_000 }] });
    await expect(saisir(f.id, 1_000, "av-1")).rejects.toThrow(/déjà enregistré/);
    await expect(saisir(f.id, 40_001, "AV-2")).rejects.toThrow(/plus que/);
    await expect(regler(f.id, 47_201)).rejects.toThrow(/dépasse/);

    await expect(db.transaction((tx) => annulerFactureFournisseurDans(tx, org, f.id, "Erreur", admin()))).rejects.toThrow(/porte un avoir/);
    const corrige = { referenceFournisseur: f.referenceFournisseur, dateFacture: jour, echeance: jour, lignes: [{ ...f.lignes[0], quantite: 9_000 }] };
    await expect(db.transaction((tx) => modifierFactureDans(tx, org, f.id, corrige, admin()))).rejects.toThrow(/porte un avoir/);
    // Une note seule se corrige toujours.
    expect((await db.transaction((tx) => modifierFactureDans(tx, org, f.id, { ...corrige, lignes: f.lignes, notes: "Vu" }, admin()))).reste).toBe(47_200);

    await regler(f.id, 47_200);
    expect(await ouvert([f.id], "401")).toBe(0);
  });

  it("annulé, rouvre la dette ; ne reprend pas ce qui est payé", async () => {
    const f = await achat();
    await regler(f.id, 47_200);
    await expect(saisir(f.id, 20_000, "AV-3")).rejects.toThrow(/déjà payée/);
    const a = await saisir(f.id, 10_000, "AV-3");
    expect(a.reste).toBe(0);
    expect(await ouvert([f.id], "401")).toBe(0);
    const [{ id }] = (await lue(f.id)).avoirs;
    expect(await db.transaction((tx) => annulerAvoirFournisseurDans(tx, org, id, "Erreur", admin()))).toMatchObject({ reste: 11_800 });
    await expect(db.transaction((tx) => annulerAvoirFournisseurDans(tx, org, id, "Erreur", admin()))).rejects.toThrow(/déjà annulé/);
    // Le papier se ressaisit, l'ancien étant annulé.
    expect((await saisir(f.id, 10_000, "AV-3")).reste).toBe(0);
    expect(await ouvert([f.id], "401")).toBe(0);
  });
});
