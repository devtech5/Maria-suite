import { and, eq, isNull, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { piecesCommerciales, reglementsPiece } from "@/db/schema";
import { ecritures, lignesEcriture } from "@/modules/comptabilite/schema";
import {
  annulerAvoirDans,
  annulerDevisDans,
  annulerFactureClientDans,
  corrigerFactureDans,
  modifierDevisDans,
  supprimerAvoirDans,
  supprimerDevisDans,
  supprimerFactureClientDans,
  type ActeurDevis,
  type ActeurFactureClient,
} from "@/modules/facturation/correction-factures";
import { convertirDevisDans, deciderDevisDans, emettreDans, encaisserDans, enregistrerBrouillonDans } from "@/modules/facturation/creation";
import { creerTiersPour } from "@/modules/tiers/creation";
import { creerCompteDans, soldeDuCompte } from "@/modules/tresorerie/creation";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
let client: string;
let caisse: string;

const aujourdhui = new Date().toISOString().slice(0, 10);
const ligne = (designation: string, prix: number) => ({ articleId: null, designation, quantite: 1000, prixUnitaireHt: prix });

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  ({ id: client } = await creerTiersPour(org, { nom: "Société Ivoirienne de Béton", nature: "entreprise" }, user));
  ({ id: caisse } = await db.transaction((tx) => creerCompteDans(tx, org, { nom: "Caisse siège", nature: "caisse", compte: "571", seuilAlerte: 0 }, user)));
});
afterAll(async () => fermer());

const admin = (): ActeurFactureClient => ({ userId: user, annule: true, administre: true });
const annuleur = (): ActeurFactureClient => ({ userId: user, annule: true, administre: false });
const piece = async (id: string) => (await db.select().from(piecesCommerciales).where(eq(piecesCommerciales.id, id)))[0];
const solde = (compte: string) => soldeDuCompte(db, org, compte);

async function facture(prix = 100_000) {
  const { id } = await db.transaction((tx) => enregistrerBrouillonDans(tx, org, { nature: "facture", clientId: client, datePiece: aujourdhui, creerServices: true, lignes: [ligne("Étude de sol", prix)] }, user));
  const { numero } = await db.transaction((tx) => emettreDans(tx, org, id, user));
  return { id, numero };
}
const encaisser = (pieceId: string, montant: number) =>
  db.transaction((tx) => encaisserDans(tx, org, { pieceId, montant, moyen: "especes", date: aujourdhui, compteTresorerieId: caisse }, user));
async function ouvertAu411(pieceIds: string[]) {
  let n = 0;
  for (const id of pieceIds) {
    n += (
      await db
        .select({ id: lignesEcriture.id })
        .from(lignesEcriture)
        .innerJoin(ecritures, eq(ecritures.id, lignesEcriture.ecritureId))
        .where(and(eq(ecritures.pieceId, id), like(lignesEcriture.compte, "411%"), isNull(lignesEcriture.lettrage)))
    ).length;
  }
  return n;
}

describe("factures clients : rectifier, annuler, supprimer", () => {
  it("annule par avoir : non réglée par qui annule ; réglée seulement par qui administre, règlements contrepassés", async () => {
    const libre = await facture();
    await db.transaction((tx) => annulerFactureClientDans(tx, org, libre.id, "Erreur de client", annuleur()));
    expect((await piece(libre.id)).statut).toBe("annulee");

    const f = await facture();
    const caisseAvant = await solde("571");
    await encaisser(f.id, 50_000);
    expect(await solde("571")).toBe(caisseAvant + 50_000);
    await expect(db.transaction((tx) => annulerFactureClientDans(tx, org, f.id, "Erreur", annuleur()))).rejects.toThrow(/administre/);
    const a = await db.transaction((tx) => annulerFactureClientDans(tx, org, f.id, "Prestation non réalisée", admin()));
    expect(a.rembourse).toBe(50_000);
    expect(await solde("571")).toBe(caisseAvant);
    expect((await piece(f.id)).statut).toBe("annulee");
    expect((await db.select().from(reglementsPiece).where(eq(reglementsPiece.pieceId, f.id)))[0].annuleLe).not.toBeNull();
    const [avoir] = await db.select().from(piecesCommerciales).where(eq(piecesCommerciales.numero, a.avoir));
    expect(await ouvertAu411([f.id, avoir.id])).toBe(0);
  });

  it("rectifie : avoir sur l'ancienne, nouvelle facture émise, règlements reportés ; jamais sous l'encaissé", async () => {
    const f = await facture(100_000);
    await encaisser(f.id, 30_000);
    const caisseAvant = await solde("571");
    await expect(
      db.transaction((tx) => corrigerFactureDans(tx, org, f.id, { clientId: client, datePiece: aujourdhui, lignes: [ligne("Étude de sol", 10_000)] }, admin())),
    ).rejects.toThrow(/encaissés/);
    await expect(
      db.transaction((tx) => corrigerFactureDans(tx, org, f.id, { clientId: client, datePiece: aujourdhui, lignes: [ligne("Étude de sol", 80_000)] }, annuleur())),
    ).rejects.toThrow(/administre/);

    const r = await db.transaction((tx) => corrigerFactureDans(tx, org, f.id, { clientId: client, datePiece: aujourdhui, lignes: [ligne("Étude de sol", 80_000)] }, admin()));
    expect(r.reportes).toBe(1);
    expect(r.nouvelle).not.toBe(f.numero);
    const ancienne = await piece(f.id);
    expect(ancienne.statut).toBe("annulee");
    expect(ancienne.motifAnnulation).toContain(r.nouvelle);
    const nouvelle = await piece(r.nouvelleId);
    expect(nouvelle).toMatchObject({ statut: "emise", remplaceId: f.id, totalHt: 80_000, totalTtc: 94_400 });
    const regs = await db.select().from(reglementsPiece).where(and(eq(reglementsPiece.pieceId, r.nouvelleId), isNull(reglementsPiece.annuleLe)));
    expect(regs.map((x) => x.montant)).toEqual([30_000]);
    // L'argent ressort puis rentre le même jour : la caisse n'a pas bougé.
    expect(await solde("571")).toBe(caisseAvant);
  });

  it("supprime avec son avoir, réservé à qui administre", async () => {
    const f = await facture();
    await expect(db.transaction((tx) => supprimerFactureClientDans(tx, org, f.id, annuleur()))).rejects.toThrow(/administre/);
    const s = await db.transaction((tx) => supprimerFactureClientDans(tx, org, f.id, admin()));
    expect(s.avoir).not.toBeNull();
    expect((await piece(f.id)).deletedAt).not.toBeNull();
    const [avoir] = await db.select().from(piecesCommerciales).where(eq(piecesCommerciales.numero, s.avoir!));
    expect(avoir.deletedAt).not.toBeNull();
  });
});

describe("devis : modifier, annuler, supprimer", () => {
  const gestionnaire = (): ActeurDevis => ({ userId: user, gere: true, administre: false });
  const administrateur = (): ActeurDevis => ({ userId: user, gere: true, administre: true });
  async function devis(prix = 200_000) {
    const { id } = await db.transaction((tx) => enregistrerBrouillonDans(tx, org, { nature: "devis", clientId: client, datePiece: aujourdhui, creerServices: true, lignes: [ligne("Étude de sol", prix)] }, user));
    const { numero } = await db.transaction((tx) => emettreDans(tx, org, id, user));
    return { id, numero };
  }

  it("qui établit les pièces annule un devis envoyé ; accepté, seul qui administre", async () => {
    const d = await devis();
    await db.transaction((tx) => annulerDevisDans(tx, org, d.id, "Offre retirée", gestionnaire()));
    expect(await piece(d.id)).toMatchObject({ statut: "annulee", motifAnnulation: "Offre retirée" });

    const accepte = await devis();
    await db.transaction((tx) => deciderDevisDans(tx, org, accepte.id, "acceptee", user));
    await expect(db.transaction((tx) => annulerDevisDans(tx, org, accepte.id, "Erreur", gestionnaire()))).rejects.toThrow(/administre/);
    await db.transaction((tx) => annulerDevisDans(tx, org, accepte.id, "Client parti", administrateur()));
    await expect(db.transaction((tx) => convertirDevisDans(tx, org, accepte.id, user))).rejects.toThrow();
  });

  it("modifie par nouvelle version émise, l'ancien annulé ; un devis facturé ne se touche plus", async () => {
    const d = await devis(200_000);
    await expect(db.transaction((tx) => modifierDevisDans(tx, org, d.id, { clientId: client, datePiece: aujourdhui, lignes: [ligne("Étude de sol", 150_000)] }, gestionnaire()))).rejects.toThrow(/administre/);
    const r = await db.transaction((tx) => modifierDevisDans(tx, org, d.id, { clientId: client, datePiece: aujourdhui, lignes: [ligne("Étude de sol", 150_000)] }, administrateur()));
    expect(await piece(d.id)).toMatchObject({ statut: "annulee", motifAnnulation: `Remplacé par ${r.nouveau}` });
    expect(await piece(r.nouveauId)).toMatchObject({ nature: "devis", statut: "emise", remplaceId: d.id, totalHt: 150_000 });

    const facture = await devis();
    await db.transaction((tx) => convertirDevisDans(tx, org, facture.id, user));
    await expect(db.transaction((tx) => supprimerDevisDans(tx, org, facture.id, administrateur()))).rejects.toThrow(/facturé/);
    await expect(db.transaction((tx) => supprimerDevisDans(tx, org, r.nouveauId, gestionnaire()))).rejects.toThrow(/administre/);
    await db.transaction((tx) => supprimerDevisDans(tx, org, r.nouveauId, administrateur()));
    expect((await piece(r.nouveauId)).deletedAt).not.toBeNull();
  });
});

describe("avoirs : annuler, supprimer", () => {
  const administrateur = () => ({ userId: user, administre: true });
  const avoirDe = async (factureId: string) =>
    (await db.select().from(piecesCommerciales).where(and(eq(piecesCommerciales.origineId, factureId), eq(piecesCommerciales.nature, "avoir"))))[0];

  it("annuler l'avoir rétablit la facture, ouverte au 411, à encaisser", async () => {
    const f = await facture(100_000);
    await db.transaction((tx) => annulerFactureClientDans(tx, org, f.id, "Erreur", admin()));
    const avoir = await avoirDe(f.id);
    expect(await ouvertAu411([f.id, avoir.id])).toBe(0);
    const client411 = await solde("411");

    await expect(db.transaction((tx) => annulerAvoirDans(tx, org, avoir.id, "Erreur", { userId: user, administre: false }))).rejects.toThrow(/administre/);
    const r = await db.transaction((tx) => annulerAvoirDans(tx, org, avoir.id, "Avoir émis par erreur", administrateur()));
    expect(r.facture).toBe(f.numero);
    expect(await piece(avoir.id)).toMatchObject({ statut: "annulee", motifAnnulation: "Avoir émis par erreur" });
    expect(await piece(f.id)).toMatchObject({ statut: "emise", motifAnnulation: null });
    expect(await solde("411")).toBe(client411 + 118_000);
    expect(await ouvertAu411([avoir.id])).toBe(0);
    expect(await ouvertAu411([f.id])).toBe(1);
    // La facture rétablie se règle et se solde.
    await encaisser(f.id, 118_000);
    expect(await ouvertAu411([f.id])).toBe(0);
  });

  it("refuse l'avoir d'une facture rectifiée ; supprime un avoir annulé", async () => {
    const f = await facture(100_000);
    const r = await db.transaction((tx) => corrigerFactureDans(tx, org, f.id, { clientId: client, datePiece: aujourdhui, lignes: [ligne("Étude de sol", 90_000)] }, admin()));
    const avoir = await avoirDe(f.id);
    await expect(db.transaction((tx) => annulerAvoirDans(tx, org, avoir.id, "Erreur", administrateur()))).rejects.toThrow(new RegExp(r.nouvelle));

    const g = await facture(50_000);
    await db.transaction((tx) => annulerFactureClientDans(tx, org, g.id, "Erreur", admin()));
    const a2 = await avoirDe(g.id);
    const s = await db.transaction((tx) => supprimerAvoirDans(tx, org, a2.id, administrateur()));
    expect(s.facture).toBe(g.numero);
    expect((await piece(a2.id)).deletedAt).not.toBeNull();
    expect((await piece(g.id)).statut).toBe("emise");
  });
});
