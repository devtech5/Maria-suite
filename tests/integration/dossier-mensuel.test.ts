import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { comptesTresorerie, dossiersMensuels, ecritures, lignesEcriture, periodesPaie } from "@/db/schema";
import { newId } from "@/lib/ids";
import { dossierMensuel, enregistrerNotePour, listerDossiers, relancerDossierPour, reprendrePour, transmettrePour } from "@/modules/comptabilite/dossier";
import { SECTIONS_DOSSIER, chiffresCles } from "@/modules/comptabilite/dossier-regles";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
const MOIS = "2027-01";
const NOTE = "Relancer les deux factures échues avant le 15.";

async function ecrire(numero: string, dateEcriture: string, lignes: { compte: string; debit?: number; credit?: number }[]) {
  const id = newId();
  await db.insert(ecritures).values({ id, organizationId: org, journal: "OD", numero, exercice: dateEcriture.slice(0, 4), dateEcriture, libelle: numero, origine: "facture", pieceNumero: numero });
  await db.insert(lignesEcriture).values(lignes.map((l, ordre) => ({ ecritureId: id, organizationId: org, libelleCompte: `Compte ${l.compte}`, ordre, ...l })));
}
const montant = async (libelle: string) => chiffresCles((await dossierMensuel(org, MOIS, "2027-02-06")).contenu).find((c) => c.libelle === libelle)?.montant;

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  await db.insert(comptesTresorerie).values({ organizationId: org, nom: "Caisse", nature: "caisse", compte: "571" });
  await ecrire("E1", "2027-01-10", [{ compte: "571", debit: 1_000_000 }, { compte: "705", credit: 1_000_000 }]);
  await ecrire("E2", "2027-01-20", [{ compte: "604", debit: 300_000 }, { compte: "571", credit: 300_000 }]);
  // Hors du mois : ne doit pas y entrer.
  await ecrire("E3", "2027-02-02", [{ compte: "604", debit: 50_000 }, { compte: "571", credit: 50_000 }]);
  await db.insert(periodesPaie).values({ organizationId: org, mois: MOIS, statut: "validee", valideeLe: new Date("2027-02-01T10:00:00Z"), ecriture: "OD-1", baremeApplique: {} as never, totalBrut: 500_000, totalNet: 420_000, totalCnps: 60_000, totalImpot: 20_000 });
});
afterAll(async () => fermer());

describe("dossier mensuel de la direction", () => {
  it("calcule les huit états du mois, sans déborder sur le suivant", async () => {
    const d = await dossierMensuel(org, MOIS, "2027-02-06");
    expect(d.situation).toBe("a_transmettre");
    expect(d.contenu.map((e) => e.cle)).toEqual(SECTIONS_DOSSIER.flatMap((s) => s.rapports));
    expect(d.contenu.filter((e) => e.resultat === null)).toEqual([]);
    expect(await montant("Résultat du mois")).toBe(700_000);
    expect(await montant("Trésorerie")).toBe(700_000);
    const fiscal = d.contenu.find((e) => e.cle === "obligations-fiscales")!.resultat!;
    expect(fiscal.lignes.map((l) => [l.obligation, l.montant])).toEqual(
      expect.arrayContaining([
        ["Cotisations sociales (CNPS)", 60_000],
        ["Impôt sur salaires (DGI)", 20_000],
      ]),
    );
  });

  it("refuse de partir sans note, garde la note enregistrée", async () => {
    await expect(transmettrePour(org, { userId: user, nom: "Awa" }, MOIS, "", "2027-02-06")).rejects.toThrow(/note/);
    await enregistrerNotePour(org, user, MOIS, "Brouillon");
    expect((await dossierMensuel(org, MOIS, "2027-02-06")).note).toBe("Brouillon");
  });

  it("fige les états à la transmission et ferme la note", async () => {
    await transmettrePour(org, { userId: user, nom: "Awa" }, MOIS, NOTE, "2027-02-06");
    await ecrire("E4", "2027-01-31", [{ compte: "604", debit: 100_000 }, { compte: "571", credit: 100_000 }]);
    expect(await montant("Résultat du mois")).toBe(700_000);
    const [ligne] = (await listerDossiers(org, "2027-02-06")).filter((d) => d.mois === MOIS);
    expect([ligne.situation, ligne.transmisPar]).toEqual(["transmis", "Awa"]);
    await expect(enregistrerNotePour(org, user, MOIS, "Autre")).rejects.toThrow(/transmis/);
    await expect(transmettrePour(org, { userId: user, nom: "Awa" }, MOIS, NOTE, "2027-02-06")).rejects.toThrow(/déjà/);
  });

  it("ne relance pas un dossier transmis ; repris, il se recalcule et se relance une fois par semaine", async () => {
    expect(await relancerDossierPour(org, "2027-02-06")).toBe(false);
    await reprendrePour(org, user, MOIS);
    expect(await montant("Résultat du mois")).toBe(600_000);
    expect((await dossierMensuel(org, MOIS, "2027-02-06")).note).toBe(NOTE);
    expect(await relancerDossierPour(org, "2027-02-06")).toBe(true);
    expect(await relancerDossierPour(org, "2027-02-06")).toBe(false);
  });

  it("ne relance pas un mois sans écriture ni une autre entreprise", async () => {
    const autre = await semerEntreprise(db, "Autre");
    expect(await relancerDossierPour(autre.organizationId, "2027-02-06")).toBe(false);
    expect(await db.select().from(dossiersMensuels).where(eq(dossiersMensuels.organizationId, autre.organizationId))).toEqual([]);
    expect(chiffresCles((await dossierMensuel(autre.organizationId, MOIS, "2027-02-06")).contenu).every((c) => c.montant === 0)).toBe(true);
  });
});
