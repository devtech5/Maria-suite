import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { db as Db } from "@/db";
import { ecritures, lignesEcriture, periodesPaie } from "@/db/schema";
import { newId } from "@/lib/ids";
import { ajouterObligationPour, cocherTachePour, echeancesFiscales, honorerObligationPour, programmeDu, rappelerEcheancesPour, retirerObligationPour } from "@/modules/comptabilite/programme";

import { ouvrirBaseDeTest, semerEntreprise } from "./base";

let db: typeof Db;
let fermer: () => Promise<void>;
let org: string;
let user: string;
const JOUR = "2027-02-10";
const PATENTE = { libelle: "Patente", organisme: "DGI", periodicite: "annuelle", echeance: "2027-03-31", notes: null };

beforeAll(async () => {
  ({ db, fermer } = await ouvrirBaseDeTest());
  ({ organizationId: org, userId: user } = await semerEntreprise(db));
  const id = newId();
  await db.insert(ecritures).values({ id, organizationId: org, journal: "VE", numero: "VE-1", exercice: "2027", dateEcriture: "2027-01-10", libelle: "Facture", origine: "facture", pieceNumero: "F-1" });
  await db.insert(lignesEcriture).values([
    { ecritureId: id, organizationId: org, compte: "411", libelleCompte: "Clients", debit: 1_180_000, ordre: 0 },
    { ecritureId: id, organizationId: org, compte: "705", libelleCompte: "Travaux", credit: 1_000_000, ordre: 1 },
    { ecritureId: id, organizationId: org, compte: "4431", libelleCompte: "TVA", credit: 180_000, ordre: 2 },
  ]);
  await db.insert(periodesPaie).values({
    organizationId: org, mois: "2027-01", statut: "validee", valideeLe: new Date("2027-02-01T10:00:00Z"), ecriture: "OD-1", baremeApplique: {} as never, totalCnps: 60_000, totalImpot: 20_000, impotVerseLe: "2027-02-05", impotEcriture: "BQ-1",
  });
});
afterAll(async () => fermer());

const cles = async (jour = JOUR) => (await echeancesFiscales(org, jour)).map((e) => e.cle.split(":").slice(0, 2).join(":"));

describe("échéances fiscales", () => {
  it("réunissent la TVA et la CNPS dues, sans ce qui est versé", async () => {
    const liste = await echeancesFiscales(org, JOUR);
    expect(liste.find((e) => e.cle === "tva:2027-01")).toMatchObject({ echeance: "2027-02-15", montant: 180_000, estime: true });
    expect(liste.find((e) => e.cle === "cnps:2027-01")).toMatchObject({ montant: 60_000, estime: false });
    expect(await cles()).not.toContain("its:2027-01");
  });

  it("rappellent une fois avant, une fois en retard", async () => {
    expect(await rappelerEcheancesPour(org, JOUR)).toBe(2);
    expect(await rappelerEcheancesPour(org, "2027-02-14")).toBe(0);
    expect(await rappelerEcheancesPour(org, "2027-02-16")).toBe(2);
    expect(await rappelerEcheancesPour(org, "2027-02-17")).toBe(0);
  });

  it("avancent une obligation honorée, une seule fois par échéance", async () => {
    const id = await ajouterObligationPour(org, user, PATENTE);
    expect(await cles()).toContain(`obligation:${id}`);
    expect(await honorerObligationPour(org, user, id, "2027-03-31")).toEqual({ suivante: "2028-03-31" });
    await expect(honorerObligationPour(org, user, id, "2027-03-31")).rejects.toThrow(/cochée/);
    // Plus d'un an d'avance : hors de l'écran.
    expect(await cles()).not.toContain(`obligation:${id}`);
    const autre = await semerEntreprise(db, "Autre");
    await expect(retirerObligationPour(autre.organizationId, autre.userId, id)).rejects.toThrow(/introuvable/);
    await retirerObligationPour(org, user, id);
    expect(await cles("2028-03-01")).not.toContain(`obligation:${id}`);
  });

  it("refusent une saisie incomplète", async () => {
    await expect(ajouterObligationPour(org, user, { ...PATENTE, echeance: "" })).rejects.toThrow(/échéance/);
    await expect(ajouterObligationPour(org, user, { ...PATENTE, periodicite: "parfois" })).rejects.toThrow(/périodicité/);
  });
});

describe("programme de la semaine", () => {
  it("se coche, se rouvre et se vide à la période suivante", async () => {
    const auteur = { userId: user, nom: "Awa" };
    await cocherTachePour(org, auteur, "mardi", "2027-02-09", true);
    await cocherTachePour(org, auteur, "mardi", "2027-02-09", true);
    await cocherTachePour(org, auteur, "quotidien", "2027-02-08", true);
    expect(await programmeDu(org, "2027-02-08")).toEqual(new Map([["mardi", "Awa"], ["quotidien", "Awa"]]));
    expect(await programmeDu(org, "2027-02-12")).toEqual(new Map([["mardi", "Awa"]]));
    expect((await programmeDu(org, "2027-02-15")).size).toBe(0);
    await cocherTachePour(org, auteur, "mardi", "2027-02-11", false);
    expect((await programmeDu(org, "2027-02-12")).size).toBe(0);
    await expect(cocherTachePour(org, auteur, "samedi", "2027-02-11", true)).rejects.toThrow(/inconnue/);
  });
});
