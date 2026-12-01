import { and, eq, isNull, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { annulerFactureFournisseurDans, modifierFactureDans, supprimerFactureDans, type ActeurFacture } from "@/modules/achats/correction-factures";
import { enregistrerFacturePour, reglerDans } from "@/modules/achats/creation";
import { listerFactures } from "@/modules/achats/requetes";
import { facturesFournisseur, reglementsFournisseur } from "@/modules/achats/schema";
import { ecritures, lignesEcriture } from "@/modules/comptabilite/schema";
import { creerTiersPour } from "@/modules/tiers/creation";
import { creerCompteDans, soldeDuCompte } from "@/modules/tresorerie/creation";
import { enregistrerMouvementDans } from "@/modules/tresorerie/creation-mouvements";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let caisse: string;
let fournisseur: string;

const aujourdhui = new Date().toISOString().slice(0, 10);
const ciment = { designation: "Ciment CPJ 45", quantite: 10_000, prixUnitaireHt: 5_000, tauxTva: 1800, compteAchat: "601" };
let rang = 0;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ id: caisse } = await db.transaction((tx) => creerCompteDans(tx, org, { nom: "Caisse siège", nature: "caisse", compte: "571", seuilAlerte: 0 }, user)));
  await db.transaction((tx) => enregistrerMouvementDans(tx, org, { compteId: caisse, nature: "apport", montant: 1_000_000, date: aujourdhui }, user));
  ({ id: fournisseur } = await creerTiersPour(org, { nom: "Société Ivoirienne de Ciment", estFournisseur: true }, user));
});
afterAll(async () => fermer());

const administrateur: ActeurFacture = { userId: "", saisit: true, administre: true };
const saisisseur: ActeurFacture = { userId: "", saisit: true, administre: false };
const admin = () => ({ ...administrateur, userId: user });
const saisie = () => ({ ...saisisseur, userId: user });

async function facture(lignes = [ciment]) {
  const reference = `SIC-${++rang}`;
  await enregistrerFacturePour(org, { fournisseurId: fournisseur, referenceFournisseur: reference, dateFacture: aujourdhui, echeance: aujourdhui, lignes }, null, user);
  const [f] = await db.select().from(facturesFournisseur).where(eq(facturesFournisseur.referenceFournisseur, reference));
  return f;
}
const ligne = async (id: string) => (await db.select().from(facturesFournisseur).where(eq(facturesFournisseur.id, id)))[0];
const solde = (compte: string) => soldeDuCompte(db, org, compte);
const regler = (id: string, montant: number) => db.transaction((tx) => reglerDans(tx, org, id, { montant, compteTresorerieId: caisse, date: aujourdhui }, user));
async function ouvertAu401(id: string) {
  const l = await db
    .select({ id: lignesEcriture.id })
    .from(lignesEcriture)
    .innerJoin(ecritures, eq(ecritures.id, lignesEcriture.ecritureId))
    .where(and(eq(ecritures.pieceId, id), like(lignesEcriture.compte, "401%"), isNull(lignesEcriture.lettrage)));
  return l.length;
}

describe("factures fournisseurs : modifier, annuler, supprimer", () => {
  it("modifie numéro et échéance sans écriture ; les lignes par contre-passation, jamais sous le réglé", async () => {
    const f = await facture();
    expect(f.totalTtc).toBe(59_000);
    const dette = await solde("401");

    const m = await db.transaction((tx) => modifierFactureDans(tx, org, f.id, { referenceFournisseur: "SIC-CORR", dateFacture: aujourdhui, echeance: "2027-12-31", lignes: [ciment] }, admin()));
    expect(m.correction).toBeNull();
    expect(await ligne(f.id)).toMatchObject({ referenceFournisseur: "SIC-CORR", echeance: "2027-12-31", ecriture: f.ecriture, version: 2 });

    await regler(f.id, 30_000);
    // 8 sacs : 40 000 HT, 47 200 TTC, au-dessus des 30 000 réglés.
    const m2 = await db.transaction((tx) => modifierFactureDans(tx, org, f.id, { referenceFournisseur: "SIC-CORR", dateFacture: aujourdhui, echeance: "2027-12-31", lignes: [{ ...ciment, quantite: 8_000 }] }, admin()));
    expect(m2.correction).not.toBeNull();
    expect(m2.reste).toBe(17_200);
    expect(await ligne(f.id)).toMatchObject({ totalHt: 40_000, totalTva: 7_200, totalTtc: 47_200, ecriture: m2.correction!.nouvelle });
    expect(await solde("401")).toBe(dette + 30_000 + 59_000 - 47_200);

    await expect(
      db.transaction((tx) => modifierFactureDans(tx, org, f.id, { referenceFournisseur: "SIC-CORR", dateFacture: aujourdhui, echeance: "2027-12-31", lignes: [{ ...ciment, quantite: 1_000 }] }, admin())),
    ).rejects.toThrow(/déjà réglés/);
    await expect(db.transaction((tx) => modifierFactureDans(tx, org, f.id, { referenceFournisseur: "X", dateFacture: aujourdhui, echeance: aujourdhui, lignes: [ciment] }, saisie()))).rejects.toThrow(/administre/);

    // Payée pile : la facture se lettre, plus rien d'ouvert au 401.
    await regler(f.id, 17_200);
    expect(await ouvertAu401(f.id)).toBe(0);
  });

  it("qui saisit annule une facture non réglée ; réglée, seul qui administre, et l'argent revient à la caisse", async () => {
    const libre = await facture();
    await db.transaction((tx) => annulerFactureFournisseurDans(tx, org, libre.id, "Saisie en double", saisie()));
    expect((await ligne(libre.id)).statut).toBe("annulee");
    expect(await ouvertAu401(libre.id)).toBe(0);

    const f = await facture();
    const caisseAvant = await solde("571");
    await regler(f.id, 20_000);
    await expect(db.transaction((tx) => annulerFactureFournisseurDans(tx, org, f.id, "Erreur", saisie()))).rejects.toThrow(/administre/);
    await expect(db.transaction((tx) => annulerFactureFournisseurDans(tx, org, f.id, " ", admin()))).rejects.toThrow(/motif/);
    const a = await db.transaction((tx) => annulerFactureFournisseurDans(tx, org, f.id, "Facture refusée", admin()));
    expect(a.reglements).toBe(1);
    expect(await solde("571")).toBe(caisseAvant);
    expect(await ligne(f.id)).toMatchObject({ statut: "annulee", motifAnnulation: "Facture refusée", annulationEcriture: a.contrepassee });
    expect((await db.select().from(reglementsFournisseur).where(eq(reglementsFournisseur.factureId, f.id)))[0].annuleLe).not.toBeNull();
    expect(await ouvertAu401(f.id)).toBe(0);
    const vue = (await listerFactures(org, {})).find((v) => v.id === f.id)!;
    expect(vue).toMatchObject({ regle: 0, reste: 0, reglements: [] });
    await expect(db.transaction((tx) => annulerFactureFournisseurDans(tx, org, f.id, "Encore", admin()))).rejects.toThrow(/déjà annulée/);
  });

  it("supprime en contrepassant d'abord si elle n'était pas annulée ; réservé à qui administre", async () => {
    const f = await facture();
    const dette = await solde("401");
    await expect(db.transaction((tx) => supprimerFactureDans(tx, org, f.id, saisie()))).rejects.toThrow(/administre/);
    const s = await db.transaction((tx) => supprimerFactureDans(tx, org, f.id, admin()));
    expect(s.contrepassee).not.toBeNull();
    expect(await solde("401")).toBe(dette + 59_000);
    expect((await ligne(f.id)).deletedAt).not.toBeNull();
    expect((await listerFactures(org, {})).some((v) => v.id === f.id)).toBe(false);
  });
});
