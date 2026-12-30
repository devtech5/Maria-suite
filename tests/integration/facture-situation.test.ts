import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { piecesCommerciales, projets } from "@/db/schema";
import { newId } from "@/lib/ids";
import { ecritures, lignesEcriture } from "@/modules/comptabilite/schema";
import { annulerFactureClientDans, corrigerFactureDans } from "@/modules/facturation/correction-factures";
import { encaisserDans } from "@/modules/facturation/creation";
import { listerPieces } from "@/modules/facturation/requetes";
import { facturerSituationDans, facturesDesSituations } from "@/modules/facturation/situations";
import { annulerSituationPour, enregistrerConditionsPour, etablirSituationPour } from "@/modules/projets/situations";
import { conditionsDefaut } from "@/modules/projets/situations-regles";
import { creerTiersDans } from "@/modules/tiers/creation";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let projet: string;
let projetSansClient: string;
let client: string;

const conditions = { montantMarcheHt: 120_000_000, ...conditionsDefaut(), avanceDemarrage: 12_000_000 };
const acteur = () => ({ userId: user, annule: true, administre: true });

/** Solde d'un compte (débit − crédit) sur les écritures d'une pièce. */
async function solde(pieceIds: string[], prefixe: string, auxiliaire?: string) {
  const lignes = await db
    .select({ debit: lignesEcriture.debit, credit: lignesEcriture.credit, auxiliaire: lignesEcriture.auxiliaire })
    .from(lignesEcriture)
    .innerJoin(ecritures, eq(ecritures.id, lignesEcriture.ecritureId))
    .where(and(eq(lignesEcriture.organizationId, org), inArray(ecritures.pieceId, pieceIds), like(lignesEcriture.compte, `${prefixe}%`)));
  return lignes.filter((l) => auxiliaire === undefined || l.auxiliaire === auxiliaire).reduce((s, l) => s + Number(l.debit) - Number(l.credit), 0);
}

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ id: client } = await db.transaction((tx) => creerTiersDans(tx, org, { nom: "Mairie de Cocody", estClient: true }, user)));
  projet = newId();
  projetSansClient = newId();
  await db.insert(projets).values([
    { id: projet, organizationId: org, code: "CH-020", nom: "Groupe scolaire", clientId: client, statut: "en_cours", prixVente: 120_000_000 },
    { id: projetSansClient, organizationId: org, code: "CH-021", nom: "Sans client", statut: "en_cours", prixVente: 10_000_000 },
  ]);
  await enregistrerConditionsPour(org, user, projet, conditions);
  await enregistrerConditionsPour(org, user, projetSansClient, { ...conditions, montantMarcheHt: 10_000_000, avanceDemarrage: 0 });
});
afterAll(async () => fermer());

describe("facturer une situation de travaux", () => {
  let situation: string;
  let facture: string;

  it("émet la facture au HT de la période, retenue et avance déduites", async () => {
    situation = (await etablirSituationPour(org, user, { projetId: projet, cumulTravauxHt: 24_000_000, arreteeAu: "2026-11-30" })).id;
    const r = await db.transaction((tx) => facturerSituationDans(tx, org, situation, user, "2026-12-05"));
    facture = r.id;
    expect(r.numero).toMatch(/^FAC-2026-\d{5}$/);
    // 24 M HT, TVA 4,32 M, retenue 5 % = 1,2 M, avance 12 M × 24/120 = 2,4 M.
    expect(r.netAPayer).toBe(24_720_000);
    const p = (await listerPieces(org)).find((x) => x.id === facture)!;
    expect(p).toMatchObject({
      statut: "emise",
      totalHt: 24_000_000,
      totalTva: 4_320_000,
      totalTtc: 28_320_000,
      retenueGarantie: 1_200_000,
      avanceImputee: 2_400_000,
      netAPayer: 24_720_000,
      projetId: projet,
    });
    expect(p.situationNumero).toMatch(/^SIT-/);
  });

  it("passe la facture au 705 puis isole retenue (4117) et avance (4191) : le 411 ne garde que le net", async () => {
    expect(await solde([facture], "705")).toBe(-24_000_000);
    expect(await solde([facture], "4117")).toBe(1_200_000);
    expect(await solde([facture], "4191")).toBe(2_400_000);
    expect(await solde([facture], "411")).toBe(24_720_000 + 1_200_000); // 4117 commence par 411 : 411 auxiliaire = net
  });

  it("refuse une seconde facture de la même situation, et l'annulation de la situation facturée", async () => {
    await expect(db.transaction((tx) => facturerSituationDans(tx, org, situation, user, "2026-12-05"))).rejects.toThrow(/déjà facturée/);
    await expect(annulerSituationPour(org, user, situation, "Erreur de métré")).rejects.toThrow(/annulez d'abord la facture/);
  });

  it("encaisse jusqu'au net à payer, pas au-delà, puis lettre le 411", async () => {
    await expect(
      db.transaction((tx) => encaisserDans(tx, org, { pieceId: facture, montant: 24_720_001, moyen: "banque", date: "2026-12-10" }, user)),
    ).rejects.toThrow(/reste dû \(24.720.000 F\)/);
    const r1 = await db.transaction((tx) => encaisserDans(tx, org, { pieceId: facture, montant: 20_000_000, moyen: "banque", date: "2026-12-10" }, user));
    expect(r1.reste).toBe(4_720_000);
    expect((await facturesDesSituations(org, projet)).get(situation)).toMatchObject({ netAPayer: 24_720_000, regle: 20_000_000 });
    const r2 = await db.transaction((tx) => encaisserDans(tx, org, { pieceId: facture, montant: 4_720_000, moyen: "banque", date: "2026-12-11" }, user));
    expect(r2.reste).toBe(0);
    const ouvertes = await db
      .select({ id: lignesEcriture.id })
      .from(lignesEcriture)
      .innerJoin(ecritures, eq(ecritures.id, lignesEcriture.ecritureId))
      .where(and(eq(ecritures.pieceId, facture), eq(lignesEcriture.compte, "411"), isNull(lignesEcriture.lettrage)));
    expect(ouvertes).toHaveLength(0);
  });

  it("ne se rectifie pas ; s'annule par avoir avec ses déductions, et la situation se refacture", async () => {
    await expect(
      db.transaction((tx) =>
        corrigerFactureDans(tx, org, facture, { clientId: client, datePiece: "2026-12-12", lignes: [{ articleId: null, designation: "x", quantite: 1000, prixUnitaireHt: 1 }] }, acteur()),
      ),
    ).rejects.toThrow(/situation de travaux/);
    const { avoir } = await db.transaction((tx) => annulerFactureClientDans(tx, org, facture, "Erreur de date", acteur()));
    expect(avoir).toMatch(/^AVO-/);
    const [av] = await db.select({ id: piecesCommerciales.id }).from(piecesCommerciales).where(eq(piecesCommerciales.numero, avoir));
    expect(await solde([facture, av.id], "4117")).toBe(0);
    expect(await solde([facture, av.id], "4191")).toBe(0);
    expect(await solde([facture, av.id], "705")).toBe(0);
    const r = await db.transaction((tx) => facturerSituationDans(tx, org, situation, user, "2026-12-13"));
    expect(r.netAPayer).toBe(24_720_000);
  });

  it("exige un client sur le projet", async () => {
    const s = await etablirSituationPour(org, user, { projetId: projetSansClient, cumulTravauxHt: 1_000_000, arreteeAu: "2026-11-30" });
    await expect(db.transaction((tx) => facturerSituationDans(tx, org, s.id, user, "2026-12-05"))).rejects.toThrow(/n'a pas de client/);
  });
});
