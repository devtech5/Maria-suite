import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { articles, bonsCaisse, comptesTresorerie, depenses, depots, facturesFournisseur, lignesFactureFournisseur, mouvementsStock, mouvementsTresorerie, pointages, projets, tiers, workers } from "@/db/schema";
import { newId } from "@/lib/ids";
import { chantiersRentabilite, enregistrerBudgetPour, imputerPour, piecesDuChantier, piecesImputables, resteAImputer } from "@/modules/comptabilite/chantiers";
import { enregistrerConditionsPour, etablirSituationPour } from "@/modules/projets/situations";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
const projet = newId();
const autre = newId();
const facture = newId();
const bon = newId();
const sortie = newId();
const versement = newId();

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  const [fournisseur, caisse, depot, article, worker] = [newId(), newId(), newId(), newId(), newId()];
  await db.insert(projets).values([
    { id: projet, organizationId: org, code: "CH001", nom: "Villa", statut: "en_cours" },
    { id: autre, organizationId: org, code: "CH002", nom: "Clôture", statut: "annule" },
  ]);
  await db.insert(tiers).values({ id: fournisseur, organizationId: org, code: "F-1", nom: "Quincaillerie" });
  await db.insert(comptesTresorerie).values({ id: caisse, organizationId: org, nom: "Caisse", nature: "caisse", compte: "571" });
  await db.insert(depots).values({ id: depot, organizationId: org, code: "D1", nom: "Dépôt" });
  await db.insert(articles).values({ id: article, organizationId: org, reference: "CIM", designation: "Ciment" });
  await db.insert(workers).values({ id: worker, organizationId: org, code: "I-1", nom: "Maçon", qualification: "Maçon" });
  await db.insert(facturesFournisseur).values({
    id: facture, organizationId: org, numero: "FF-1", referenceFournisseur: "A1", fournisseurId: fournisseur, fournisseurNom: "Quincaillerie",
    dateFacture: "2026-12-01", echeance: "2026-12-31", totalHt: 1_000_000, totalTva: 180_000, totalTtc: 1_180_000, ecriture: "E1", userId: user,
  });
  await db.insert(lignesFactureFournisseur).values({ organizationId: org, factureId: facture, designation: "Fer", quantite: 1_000, prixUnitaireHt: 1_000_000, tauxTva: 1_800, compteAchat: "604" });
  await db.insert(bonsCaisse).values({
    id: bon, organizationId: org, numero: "BC-1", caisseId: caisse, nature: "carburant", montant: 50_000, beneficiaire: "Chauffeur", motif: "Gasoil",
    statut: "decaisse", demandeParUserId: user, decaisseLe: new Date("2026-12-05T10:00:00Z"), ecriture: "E2",
  });
  await db.insert(mouvementsStock).values({
    id: sortie, organizationId: org, depotId: depot, articleId: article, type: "ajustement", quantite: -80_000, coutUnitaire: 5_000, piece: "INV-1", motif: "Coulage dalle", effectueLe: new Date("2026-12-06T10:00:00Z"),
  });
  await db.insert(mouvementsTresorerie).values({
    id: versement, organizationId: org, numero: "MVT-1", compteId: caisse, nature: "client", montant: 2_000_000, dateOperation: "2026-12-02", libelle: "Acompte", ecriture: "E3", userId: user,
  });
  await db.insert(depenses).values({
    organizationId: org, numero: "DPS-1", projetId: projet, objet: "Sable", categorie: "materiaux", montant: 118_000, tauxTva: 1_800, statut: "payee",
    approuveeLe: new Date("2026-12-03T10:00:00Z"), payeeLe: new Date("2026-12-03T10:00:00Z"), moyen: "especes",
  });
  await db.insert(pointages).values({
    organizationId: org, workerId: worker, quantite: 10_000, taux: 7_000, mode: "journee", uniteLibelle: "jour", montant: 70_000, piece: "PT-1", projetId: projet, effectueLe: new Date("2026-12-04T10:00:00Z"),
  } as never);
});
afterAll(async () => fermer());

const lire = async (au?: string) => (await chantiersRentabilite(org, { projetId: projet, au }))[0];

describe("rentabilité des chantiers sur une vraie base", () => {
  it("propose toutes les pièces sans chantier, avec leur nature", async () => {
    const pieces = await piecesImputables(org, { etat: "a_imputer" });
    expect(new Map(pieces.map((p) => [p.source, [p.montant, p.suggestion]]))).toEqual(
      new Map([
        ["sortie_stock", [400_000, "materiaux"]],
        ["bon_caisse", [50_000, "carburant"]],
        ["encaissement", [2_000_000, null]],
        ["facture_fournisseur", [1_000_000, "materiaux"]],
      ]),
    );
    expect(await resteAImputer(org)).toEqual({ nombre: 3, montant: 1_450_000 });
  });

  it("compte déjà la dépense et le pointage du projet, et signale l'absence de budget", async () => {
    const c = await lire();
    expect(c.rentabilite.coutReel).toBe(170_000);
    expect(c.sansBudget).toBe(true);
  });

  it("impute, compte une fois, puis suit la pièce annulée", async () => {
    for (const [source, id] of [["facture_fournisseur", facture], ["bon_caisse", bon], ["sortie_stock", sortie], ["encaissement", versement]])
      await imputerPour(org, user, { source, sourceId: id, projetId: projet, poste: null });
    await imputerPour(org, user, { source: "bon_caisse", sourceId: bon, projetId: projet, poste: "transport" });
    const c = await lire();
    expect(c.rentabilite.coutReel).toBe(1_620_000);
    expect(c.rentabilite.postes.find((p) => p.poste === "transport")?.reel).toBe(50_000);
    // Payé : dépense TTC et bon ; la facture n'est pas réglée, le stock n'est pas un décaissement.
    expect(c.rentabilite.tresorerie).toBe(2_000_000 - 168_000);
    expect(await piecesDuChantier(org, projet)).toHaveLength(4);
    expect((await resteAImputer(org)).nombre).toBe(0);

    await db.update(facturesFournisseur).set({ statut: "annulee" }).where(sql`id = ${facture}`);
    expect((await lire()).rentabilite.coutReel).toBe(620_000);
    await db.update(facturesFournisseur).set({ statut: "comptabilisee" }).where(sql`id = ${facture}`);
  });

  it("refuse un chantier annulé et une pièce inconnue", async () => {
    await expect(imputerPour(org, user, { source: "bon_caisse", sourceId: bon, projetId: autre, poste: null })).rejects.toThrow(/annulé/);
    await expect(imputerPour(org, user, { source: "bon_caisse", sourceId: newId(), projetId: projet, poste: null })).rejects.toThrow(/introuvable/);
    await expect(imputerPour(newId(), user, { source: "bon_caisse", sourceId: bon, projetId: projet, poste: null })).rejects.toThrow(/introuvable/);
  });

  it("tient le budget par nature et la marge face à la situation", async () => {
    await enregistrerBudgetPour(org, user, projet, { materiaux: 4_000_000, main_oeuvre: 1_000_000 });
    await enregistrerBudgetPour(org, user, projet, { materiaux: 5_000_000 });
    await enregistrerConditionsPour(org, user, projet, { montantMarcheHt: 8_000_000, tauxRetenueBp: 500, avanceDemarrage: 0, remboursementDebutBp: 0, remboursementFinBp: 10_000, tauxTvaBp: 1_800 });
    await etablirSituationPour(org, user, { projetId: projet, cumulTravauxHt: 3_000_000, arreteeAu: "2026-12-10", observations: "" });
    const r = (await lire()).rentabilite;
    expect(r.budget).toBe(5_000_000);
    expect(r.margePrevue).toBe(3_000_000);
    expect(r.margeReelle).toBe(1_380_000);
    expect(r.marche.nonFacture).toBe(3_000_000);
    expect(r.marche.resteAEncaisser).toBe(7_440_000);
  });

  it("s'arrête à la date demandée", async () => {
    const r = (await lire("2026-12-03")).rentabilite;
    expect(r.coutReel).toBe(1_100_000);
    expect(r.chiffreReconnu).toBe(0);
  });

  it("retire une pièce de son chantier", async () => {
    await imputerPour(org, user, { source: "facture_fournisseur", sourceId: facture, projetId: null, poste: null });
    expect((await lire()).rentabilite.coutReel).toBe(620_000);
  });
});
